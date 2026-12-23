'use strict';
/* ==========================================================================
   三国志-霸王的世界 · 武将头像第二版（SG.Avatar3D）

   头像不再另画一套二维的脸：直接拿 SG.Figure 的人物（新头：国风漫画造型，js/figure.js「头型第二版」）摆一个四分之三侧面的
   胸像，按「描线 2D」的画风（SG.DuelStyle ink2d：分档的明暗 + 墨线）渲染出来——头像与单挑、战场上的人物是同一张脸、
   同一身衣甲、同一副身量。SG.Portrait 栅格化时调 bust() 取一张透明底的胸像，叠在宣纸底与势力色边框之间。
   没有 WebGL（Node 测试、无显卡的环境）时 bust() 返回 null，SG.Portrait 退回原来的二维画法。

   公开接口
     SG.Avatar3D.ok()                    → 能不能用（第一次调用时建立离屏渲染器；自己的 WebGL 上下文，不碰游戏的主渲染器）
     SG.Avatar3D.bust(gen, color, mood)  → HTMLCanvasElement（SIZE × SIZE，透明底，脸朝画面左侧）或 null。
                                           gen：武将对象（至少 name）；color：势力色 '#hex'；mood：'neutral' | 'angry' | 'hurt' | 'win'
                                           （只是头的俯仰 / 偏转）。按 (人, 颜色, 神态) 留最近 KEEP 张（同一人的各种尺寸共用一张）。
     SG.Avatar3D.clear()                 → 清空缓存
     SG.Avatar3D.SIZE · SG.Avatar3D.stats { n, ms, maxMs, fail } · SG.Avatar3D.info()（调试：渲染器占用）

   注意：LP 着色器的全局量里，墨线的视口（lpView）与风（lpMisc.y）不是逐场景复位的——渲染前后保存 / 恢复。
   头像在两帧之间的任务里渲染，那时逐场景的全局量（昼夜、色调）都是缺省值，头像不随战场的夜色变。
   ========================================================================== */
(function () {
  const SG = (window.SG = window.SG || {});
  const SIZE = 384, KEEP = 24;
  const YAW = 32 * Math.PI / 180;          // 身子转向画面左侧
  const HEAD_BACK = 9 * Math.PI / 180;     // 头再向镜头转回一点（身侧头正：肖像的常规）
  const INK_REF = 300;                     // 墨线的粗细：按「画面高 = INK_REF 像素」算（数越小线越粗）
  let st = null, dead = false;
  const cache = new Map();
  const stats = { n: 0, ms: 0, maxMs: 0, fail: 0 };

  function init() {
    if (st) return st;
    if (dead) return null;
    if (typeof THREE === 'undefined' || typeof document === 'undefined' || !SG.Figure || !SG.LP || !SG.Figure.general) return null;
    try {
      const cv = document.createElement('canvas');
      cv.width = cv.height = SIZE;
      const renderer = new THREE.WebGLRenderer({ canvas: cv, antialias: true, alpha: true, preserveDrawingBuffer: true });
      renderer.setPixelRatio(1);
      renderer.setSize(SIZE, SIZE, false);
      renderer.outputColorSpace = THREE.LinearSRGBColorSpace;
      renderer.toneMapping = THREE.NoToneMapping;
      renderer.setClearColor(0x000000, 0);
      cv.addEventListener('webglcontextlost', () => { dead = true; st = null; cache.clear(); });
      const scene = new THREE.Scene();
      // 与水墨单挑场地白昼的一套灯相同（强度 × π）：主光自画面左上前方来，照亮朝左的脸
      const MO = (SG.DuelInk && SG.DuelInk.MOODS && SG.DuelInk.MOODS.day) || { hemiS: '#f6efe0', hemiG: '#8f8270', hemiI: 0.62, key: '#fff3dc', keyI: 0.95, rim: '#ffffff', rimI: 0.35 };
      const hemi = new THREE.HemisphereLight(new THREE.Color(MO.hemiS), new THREE.Color(MO.hemiG), Math.PI * MO.hemiI);
      const key = new THREE.DirectionalLight(new THREE.Color(MO.key), Math.PI * MO.keyI);
      const rim = new THREE.DirectionalLight(new THREE.Color(MO.rim), Math.PI * MO.rimI);
      key.position.set(-6, 10, 9); rim.position.set(5, 5, -9); rim.target.position.set(0, 1, 0);
      scene.add(hemi, key, key.target, rim, rim.target);
      const camera = new THREE.PerspectiveCamera(15, 1, 0.05, 60);
      st = { cv, renderer, scene, camera, own: new WeakMap(), v: new THREE.Vector3(), up: new THREE.Vector3(), q: new THREE.Quaternion() };
    } catch (e) {
      dead = true; st = null;            // 没有 WebGL：静静地退回二维头像
    }
    return st;
  }

  // 冠 / 髻的高度（绑定姿势里挂在头骨上的顶点的最高处；翎、缨另有骨，不算）——高冠的人取景略放远
  function hatTop(fig) {
    const tpl = fig.tpl;
    if (tpl._avTop != null) return tpl._avTop;
    const g = tpl.geometry, P = g.attributes.position, SI = g.attributes.skinIndex;
    const hi = fig._bones.indexOf(fig.bones.head);
    let top = fig.pr.H;
    if (P && SI) for (let i = 0; i < P.count; i++) if (SI.getX(i) === hi) { const y = P.getY(i); if (y > top) top = y; }
    return (tpl._avTop = top);
  }

  function render(gen, color, mood) {
    const s = st, F = SG.Figure, LP = SG.LP;
    const fig = F.general(gen, { lod: 'high', color, shadow: false });
    try {
      for (const m of [fig.weaponMesh, fig.weaponMesh2, fig.shieldMesh]) if (m) { m.visible = false; if (m.userData && m.userData.outline) m.userData.outline.visible = false; }
      fig.setPose('idle', 0, { lean: false });
      if (SG.DuelStyle && SG.DuelStyle.styleFigure) SG.DuelStyle.styleFigure(fig, 'ink2d');
      fig.root.rotation.y = -YAW;
      // 神态：只动头——怒：略低头（眼自眉下看出来）；胜：略昂；伤：偏头、垂首
      const hb = fig.bones.head;
      hb.rotateY(HEAD_BACK + (mood === 'hurt' ? -0.1 : 0));
      if (mood === 'angry') hb.rotateX(0.07); else if (mood === 'win') hb.rotateX(-0.06); else if (mood === 'hurt') { hb.rotateX(0.12); hb.rotateZ(0.1); }
      if (LP.ownMaterials) LP.ownMaterials(fig.root, s.own);
      s.scene.add(fig.root);
      fig.root.updateMatrixWorld(true);
      // 取景：头占画面高的一多半，下缘到肩；戴高冠的略放远、上方多留一点
      const HS = fig.pr.head, H = HS.H, v = s.v, up = s.up;
      fig.sockets.headTop.getWorldPosition(v);                              // 头心之上 0.55 个头高
      hb.getWorldQuaternion(s.q); up.set(0, 1, 0).applyQuaternion(s.q);
      v.addScaledVector(up, -0.55 * H);                                     // 头心
      const hat = Math.min(0.4, Math.max(0, (hatTop(fig) - fig.pr.H) / H - 0.2));          // 再高的冠就裁掉顶（脸不能太小）
      const span = (1.52 + 0.6 * hat) * H, y1 = v.y + (0.64 + 0.72 * hat) * H, cy = y1 - span / 2;
      const tx = v.x - 0.05 * H, tanV = Math.tan(s.camera.fov * Math.PI / 360), dist = span / (2 * tanV);
      s.camera.position.set(tx, cy + dist * 0.02, v.z + dist);
      s.camera.lookAt(tx, cy, v.z);
      s.camera.updateMatrixWorld(true);
      const G = LP.globals, keepView = G.lpView.value.clone(), keepWind = G.lpMisc.value.y;
      LP.setViewport(SIZE, SIZE, INK_REF, 1.4);
      G.lpMisc.value.y = 0;
      try { s.renderer.render(s.scene, s.camera); }
      finally { G.lpView.value.copy(keepView); G.lpMisc.value.y = keepWind; }
      const out = document.createElement('canvas');
      out.width = out.height = SIZE;
      out.getContext('2d').drawImage(s.cv, 0, 0);
      return out;
    } finally {
      s.scene.remove(fig.root);
      fig.dispose();
    }
  }

  const Avatar3D = {
    SIZE, stats,
    ok() { return !!init(); },
    bust(gen, color, mood) {
      if (!gen || !gen.name || !init()) return null;
      mood = mood === 'angry' || mood === 'hurt' || mood === 'win' ? mood : '';
      const key = [gen.name, gen.culture || '', gen.war, gen.intel, String(color).toLowerCase(), mood].join('|');
      let c = cache.get(key);
      if (c) { cache.delete(key); cache.set(key, c); return c; }
      const t0 = performance.now();
      try { c = render(gen, color, mood); } catch (e) { stats.fail++; if (stats.fail <= 3) console.warn('SG.Avatar3D', gen.name, e); return null; }
      const dt = performance.now() - t0;
      stats.n++; stats.ms += dt; stats.maxMs = Math.max(stats.maxMs, dt);
      cache.set(key, c);
      if (cache.size > KEEP) cache.delete(cache.keys().next().value);
      return c;
    },
    clear() { cache.clear(); },
    /** 调试：离屏渲染器占用的几何体 / 贴图 / 着色程序数（渲染完一张后人物随即释放，不应增长）。 */
    info() { const r = st && st.renderer.info; return r ? { geometries: r.memory.geometries, textures: r.memory.textures, programs: r.programs ? r.programs.length : 0, cached: cache.size } : null; },
  };
  SG.Avatar3D = Avatar3D;
})();
