'use strict';
/* ==========================================================================
   三国志-霸王的世界 · 单挑场地：水墨山水（第六版）
   单挑的背景画成一幅水墨：宣纸底色、远山淡墨（披麻 / 斧劈笔、苔点、山脚留白成雾）、中景群山与松、近景怪石与古松、
   纸面地面（干笔扫出的对决道）、日 / 月与题款朱印；几层弧形画屏围在场地后方，镜头移动时自然视差。
   全部在 canvas 上程序化绘制（不需要图片文件），按地形加景：河川 → 江面与渔舟，城墙 → 城垣与城楼，森林 → 松林，平原 → 垂柳。

   SG.DuelInk.stage(scene, info) → stage   与 duel-game.js 的 Arena 同一接口（DuelGame.play({ stage }) / 默认场地）：
       pal · torches · cheered · lp · initMood(lights, mood) · update(t) · cheer(winner, t) · dispose()
     info = { kind: 'plain'|'forest'|'hill'|'river'|'castle', mood: 'day'|'dusk'|'moon', seed, colA, colB, glyphA, glyphB }
     stage.fighters = [Warrior…]（DuelScreen 设；脚下的墨影跟着人走）· stage.setShadowCatcher(on)（立体画风：接真实投影）
   SG.DuelInk.MOODS · SG.DuelInk.paint（绘制函数，测试页用）
   ========================================================================== */
(function () {
  const SG = (window.SG = window.SG || {});
  const D2R = Math.PI / 180;

  // 宣纸、墨与点景色（day 白昼 · dusk 黄昏 · moon 月夜）
  const MOODS = {
    day:  { paper: '#EFE6D2', paper2: '#E4D8BF', ink: [34, 30, 28], far: [92, 104, 112], accent: '#B8392A', sun: 'sun', sunCol: 'rgba(196,64,44,', sunA: 0.55,
            hemiS: '#f6efe0', hemiG: '#8f8270', hemiI: 0.62, key: '#fff3dc', keyI: 0.95, rim: '#ffffff', rimI: 0.35 },
    dusk: { paper: '#EBD8B8', paper2: '#DEC59C', ink: [44, 30, 24], far: [120, 96, 92], accent: '#B8392A', sun: 'sun', sunCol: 'rgba(200,58,36,', sunA: 0.85,
            hemiS: '#ffe6c4', hemiG: '#7a5e48', hemiI: 0.58, key: '#ffd8a8', keyI: 1.0, rim: '#ffb070', rimI: 0.55 },
    moon: { paper: '#C7CBCC', paper2: '#B4BABE', ink: [22, 26, 36], far: [70, 82, 98], accent: '#A8402E', sun: 'moon', sunCol: 'rgba(250,246,232,', sunA: 0.95,
            hemiS: '#c8d4ea', hemiG: '#3c4050', hemiI: 0.5, key: '#d8e4ff', keyI: 0.75, rim: '#e8f0ff', rimI: 0.6 },
  };
  const KINDS = ['plain', 'forest', 'hill', 'river', 'castle'];

  // ---------------------------------------------------------------- 工具 --
  function rng(seed) { let a = (seed >>> 0) || 1; return () => { a |= 0; a = (a + 0x6D2B79F5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }
  const rgba = (c, a) => 'rgba(' + c[0] + ',' + c[1] + ',' + c[2] + ',' + a + ')';
  const lerp = (a, b, t) => a + (b - a) * t;
  const clamp01 = v => v < 0 ? 0 : v > 1 ? 1 : v;
  function canvas(w, h) { const c = document.createElement('canvas'); c.width = w; c.height = h; return c; }
  // 平滑的一维噪声（值噪声 + 余弦插值），给山脊、云带用
  function noise1(r, n) { const v = []; for (let i = 0; i <= n + 1; i++) v.push(r()); return x => { const i = Math.floor(x), f = x - i, k = (1 - Math.cos(f * Math.PI)) / 2, a = v[((i % n) + n) % n], b = v[(((i + 1) % n) + n) % n]; return a + (b - a) * k; }; }
  function fbm(r, oct) { const ns = []; for (let o = 0; o < oct; o++) ns.push(noise1(r, 64)); return x => { let s = 0, amp = 1, f = 1, norm = 0; for (let o = 0; o < oct; o++) { s += ns[o](x * f) * amp; norm += amp; amp *= 0.5; f *= 2.03; } return s / norm; }; }

  // 山脊线：若干尖峰（取最大）+ 分形起伏；返回每列的峰顶高度（像素，自底向上）
  function ridgeLine(W, r, o) {
    const peaks = [];
    const n = o.peaks || 6;
    for (let i = 0; i < n; i++) {
      const c = o.centers ? o.centers[i % o.centers.length] * W : r() * W;
      peaks.push({ c, h: lerp(o.hMin, o.hMax, Math.pow(r(), o.tallK || 0.8)), s: lerp(o.sMin, o.sMax, r()), p: lerp(o.pMin || 1.1, o.pMax || 1.6, r()) });
    }
    const nz = fbm(r, 5), H = new Float32Array(W);
    const base = o.base || 0;
    for (let x = 0; x < W; x++) {
      let h = base;
      for (const p of peaks) { const d = Math.abs(x - p.c) / p.s; h = Math.max(h, p.h * Math.exp(-Math.pow(d, p.p))); }
      h += (nz(x / (o.nzScale || 90)) - 0.5) * (o.nzAmp || 30) * (0.4 + h / Math.max(1, o.hMax));
      H[x] = Math.max(0, h);
    }
    // 两端压低（弧屏的边）
    const edge = Math.round(W * 0.03);
    for (let x = 0; x < edge; x++) { const k = x / edge; H[x] *= k; H[W - 1 - x] *= k; }
    return H;
  }

  // 一层山：淡墨铺底（山脚化入雾中）→ 山脊积墨 → 擦笔 → 脊线干笔 → 苔点（树另画）
  function paintMountains(ctx, W, Hc, ridge, ink, o, r) {
    const yTop = x => Hc - ridge[x];
    const body = new Path2D();
    body.moveTo(0, Hc);
    for (let x = 0; x < W; x += 2) body.lineTo(x, yTop(x));
    body.lineTo(W - 1, yTop(W - 1)); body.lineTo(W, Hc); body.closePath();
    // 1 铺底
    ctx.save();
    ctx.fillStyle = rgba(ink, o.wash);
    ctx.fill(body);
    // 2 山脊积墨：沿脊线往下的一道浓墨（模糊）
    ctx.clip(body);
    if (ctx.filter !== undefined) ctx.filter = 'blur(' + Math.max(1, o.soft * 2) + 'px)';
    ctx.lineJoin = 'round';
    for (let pass = 0; pass < 3; pass++) {
      ctx.beginPath();
      const off = (pass + 1) * o.band * 0.35;
      for (let x = 0; x < W; x += 3) { const y = yTop(x) + off; if (x === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y); }
      ctx.strokeStyle = rgba(ink, o.ridgeInk * (1 - pass * 0.28));
      ctx.lineWidth = o.band * (0.8 + pass * 0.6);
      ctx.stroke();
    }
    if (ctx.filter !== undefined) ctx.filter = 'none';
    // 3 擦笔：沿坡向的短笔（斧劈 = 粗短，披麻 = 细长微曲）
    const nStroke = Math.round(W * o.cun);
    for (let i = 0; i < nStroke; i++) {
      const x = Math.floor(r() * W), rt = ridge[x];
      if (rt < 6) continue;
      const depth = Math.pow(r(), 0.7) * Math.min(rt, o.cunDepth);
      const y = yTop(x) + depth;
      const xl = Math.max(0, x - 3), xr = Math.min(W - 1, x + 3);
      const slope = (ridge[xr] - ridge[xl]) / (xr - xl);           // > 0：往右升
      const dir = slope > 0 ? -1 : 1;
      const len = lerp(o.cunLen[0], o.cunLen[1], r()) * (1 - depth / Math.max(1, o.cunDepth) * 0.5);
      const a = o.cunA * (1 - depth / Math.max(1, o.cunDepth) * 0.7) * (0.4 + r() * 0.6);
      ctx.strokeStyle = rgba(ink, a);
      ctx.lineWidth = lerp(o.cunW[0], o.cunW[1], r());
      ctx.lineCap = 'round';
      ctx.beginPath();
      const ang = Math.atan(Math.abs(slope)) * 0.8 + 0.6;
      const dx = Math.cos(ang) * len * dir * 0.6, dy = Math.sin(ang) * len;
      ctx.moveTo(x, y);
      ctx.quadraticCurveTo(x + dx * 0.5 + (r() - 0.5) * len * 0.3, y + dy * 0.5, x + dx, y + dy);
      ctx.stroke();
    }
    ctx.restore();
    // 4 脊线干笔（断续、粗细变化）
    ctx.save();
    ctx.lineCap = 'round';
    for (let pass = 0; pass < 2; pass++) {
      let x = 0;
      while (x < W - 4) {
        const seg = 20 + Math.floor(r() * 90);
        ctx.beginPath();
        for (let k = 0; k <= seg && x + k < W; k += 2) { const xx = x + k, y = yTop(xx) + (r() - 0.5) * 0.8 + pass * 0.8; if (k === 0) ctx.moveTo(xx, y); else ctx.lineTo(xx, y); }
        ctx.strokeStyle = rgba(ink, o.lineA * (0.5 + r() * 0.5));
        ctx.lineWidth = o.lineW * (0.5 + r());
        ctx.stroke();
        x += seg + Math.floor(r() * 12);
      }
    }
    // 5 苔点
    const nDot = Math.round(W * o.dots);
    for (let i = 0; i < nDot; i++) {
      const x = Math.floor(r() * W); if (ridge[x] < 10) continue;
      const y = yTop(x) + r() * Math.min(ridge[x] * 0.3, o.band * 2.5);
      ctx.fillStyle = rgba(ink, 0.35 + r() * 0.45);
      ctx.beginPath(); ctx.ellipse(x, y, o.dotR * (0.6 + r() * 0.8), o.dotR * (0.4 + r() * 0.5), r() * 3, 0, Math.PI * 2); ctx.fill();
    }
    ctx.restore();
  }

  // 山脚化雾：自下而上擦掉（destination-out），再擦出几条横云
  function mistOut(ctx, W, Hc, o, r) {
    ctx.save();
    ctx.globalCompositeOperation = 'destination-out';
    const g = ctx.createLinearGradient(0, Hc, 0, Hc * (1 - o.foot));
    g.addColorStop(0, 'rgba(0,0,0,1)'); g.addColorStop(0.35, 'rgba(0,0,0,0.85)'); g.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = g; ctx.fillRect(0, 0, W, Hc);
    if (ctx.filter !== undefined) ctx.filter = 'blur(' + Math.round(Hc * 0.03) + 'px)';
    const nz = fbm(r, 3);
    for (let b = 0; b < (o.bands || 0); b++) {
      const yc = Hc * lerp(o.bandY[0], o.bandY[1], r()), th = Hc * lerp(0.03, 0.07, r());
      ctx.beginPath();
      ctx.moveTo(0, yc);
      const ph = r() * 50;
      for (let x = 0; x <= W; x += 16) ctx.lineTo(x, yc + (nz(x / 140 + ph) - 0.5) * th * 2.4);
      for (let x = W; x >= 0; x -= 16) ctx.lineTo(x, yc + th + (nz(x / 120 + ph + 9) - 0.5) * th * 1.8);
      ctx.closePath();
      ctx.fillStyle = 'rgba(0,0,0,' + lerp(0.55, 0.9, r()) + ')';
      ctx.fill();
    }
    ctx.restore();
  }

  // 松：微曲的干 + 几层扁的针叶团（浓墨，边缘干笔）
  function pine(ctx, x, y, h, ink, r, lean) {
    lean = lean || (r() - 0.5) * 0.5;
    ctx.save();
    ctx.lineCap = 'round';
    const top = { x: x + lean * h * 0.6, y: y - h };
    ctx.strokeStyle = rgba(ink, 0.85);
    ctx.lineWidth = Math.max(1, h * 0.06);
    ctx.beginPath(); ctx.moveTo(x, y); ctx.quadraticCurveTo(x + lean * h * 0.1 + (r() - 0.5) * h * 0.2, y - h * 0.5, top.x, top.y); ctx.stroke();
    const tiers = 3 + Math.floor(r() * 3);
    for (let i = 0; i < tiers; i++) {
      const t = 0.3 + (i / tiers) * 0.72, cx = lerp(x, top.x, t) + (r() - 0.5) * h * 0.25, cy = lerp(y, top.y, t);
      const w = h * lerp(0.55, 0.22, i / tiers) * (0.8 + r() * 0.4), hh = h * 0.08;
      for (let k = 0; k < 7; k++) {
        ctx.fillStyle = rgba(ink, 0.25 + r() * 0.35);
        ctx.beginPath(); ctx.ellipse(cx + (r() - 0.5) * w * 0.8, cy + (r() - 0.5) * hh, w * (0.25 + r() * 0.3), hh * (0.5 + r() * 0.6), (r() - 0.5) * 0.3, 0, Math.PI * 2); ctx.fill();
      }
      // 针叶的短笔
      ctx.strokeStyle = rgba(ink, 0.55);
      ctx.lineWidth = Math.max(0.6, h * 0.012);
      for (let k = 0; k < 10; k++) { const sx = cx + (r() - 0.5) * w, sy = cy + (r() - 0.5) * hh; ctx.beginPath(); ctx.moveTo(sx, sy); ctx.lineTo(sx + (r() - 0.5) * hh * 2.4, sy - hh * (0.5 + r())); ctx.stroke(); }
    }
    ctx.restore();
  }

  // 近景古松：粗干扭曲、横出的枝，枝头针叶团（画在弧屏左缘那一侧）
  function bigPine(ctx, x, y, h, ink, r, dir) {
    ctx.save();
    ctx.lineCap = 'round'; ctx.lineJoin = 'round';
    const pts = [];
    let px = x, py = y;
    for (let i = 0; i <= 8; i++) { pts.push([px, py]); py -= h / 8; px += dir * h * 0.05 * (0.5 + r()) + (r() - 0.5) * h * 0.04; }
    // 干：几道并行的干笔（深浅不一），内部留白表现树皮
    for (let pass = 0; pass < 4; pass++) {
      ctx.beginPath();
      pts.forEach(([a, b], i) => { const w = h * 0.07 * (1 - i / 10); const xx = a + (pass - 1.5) * w * 0.5; if (i === 0) ctx.moveTo(xx, b); else ctx.lineTo(xx, b); });
      ctx.strokeStyle = rgba(ink, pass === 0 || pass === 3 ? 0.9 : 0.35);
      ctx.lineWidth = pass === 0 || pass === 3 ? h * 0.012 : h * 0.03;
      ctx.stroke();
    }
    // 鳞纹
    for (let i = 0; i < 26; i++) { const k = Math.floor(r() * 7), [a, b] = pts[k]; ctx.strokeStyle = rgba(ink, 0.5); ctx.lineWidth = h * 0.005; ctx.beginPath(); ctx.arc(a + (r() - 0.5) * h * 0.06, b - r() * h / 8, h * 0.012, Math.PI * 0.1, Math.PI * 0.9); ctx.stroke(); }
    // 横枝与针叶团
    const branches = 5;
    for (let i = 0; i < branches; i++) {
      const [a, b] = pts[3 + Math.floor(r() * 5)];
      const bl = h * lerp(0.25, 0.55, r()), bd = (i % 2 ? dir : -dir * 0.6);
      const ex = a + bd * bl, ey = b - bl * lerp(0.05, 0.3, r());
      ctx.strokeStyle = rgba(ink, 0.85); ctx.lineWidth = h * 0.018;
      ctx.beginPath(); ctx.moveTo(a, b); ctx.quadraticCurveTo((a + ex) / 2, b - bl * 0.25, ex, ey); ctx.stroke();
      for (let k = 0; k < 3; k++) {
        const cx = lerp(a, ex, 0.55 + k * 0.2), cy = lerp(b, ey, 0.55 + k * 0.2) - h * 0.02, w = h * lerp(0.1, 0.18, r()), hh = h * 0.035;
        for (let j = 0; j < 9; j++) { ctx.fillStyle = rgba(ink, 0.3 + r() * 0.45); ctx.beginPath(); ctx.ellipse(cx + (r() - 0.5) * w, cy + (r() - 0.5) * hh, w * (0.2 + r() * 0.3), hh * (0.4 + r() * 0.6), (r() - 0.5) * 0.3, 0, Math.PI * 2); ctx.fill(); }
        ctx.strokeStyle = rgba(ink, 0.6); ctx.lineWidth = h * 0.003;
        for (let j = 0; j < 22; j++) { const sx = cx + (r() - 0.5) * w * 1.2, sy = cy + (r() - 0.5) * hh; ctx.beginPath(); ctx.moveTo(sx, sy); ctx.lineTo(sx + (r() - 0.5) * hh * 1.6, sy - hh * (0.6 + r())); ctx.stroke(); }
      }
    }
    ctx.restore();
  }

  // 怪石：外轮廓干笔 + 斧劈笔 + 留白的面
  function rock(ctx, x, y, w, h, ink, r) {
    ctx.save();
    const pts = [];
    const n = 9;
    for (let i = 0; i <= n; i++) { const t = i / n, ang = Math.PI * (1 - t); pts.push([x + Math.cos(ang) * w * 0.5 * (0.8 + r() * 0.3), y - Math.sin(ang) * h * (0.7 + r() * 0.35)]); }
    const p = new Path2D();
    p.moveTo(x - w / 2, y); pts.forEach(([a, b]) => p.lineTo(a, b)); p.lineTo(x + w / 2, y); p.closePath();
    ctx.fillStyle = rgba(ink, 0.22); ctx.fill(p);
    ctx.clip(p);
    for (let i = 0; i < w * 0.6; i++) {
      const sx = x - w / 2 + r() * w, sy = y - r() * h;
      ctx.strokeStyle = rgba(ink, 0.15 + r() * 0.35); ctx.lineWidth = lerp(1, w * 0.03, r()); ctx.lineCap = 'round';
      ctx.beginPath(); ctx.moveTo(sx, sy); ctx.lineTo(sx + (r() - 0.3) * w * 0.12, sy + h * lerp(0.05, 0.2, r())); ctx.stroke();
    }
    ctx.restore();
    ctx.save();
    ctx.strokeStyle = rgba(ink, 0.85); ctx.lineWidth = Math.max(1.5, w * 0.012); ctx.lineJoin = 'round'; ctx.lineCap = 'round';
    ctx.beginPath(); ctx.moveTo(x - w / 2, y); pts.forEach(([a, b]) => ctx.lineTo(a + (r() - 0.5) * 2, b)); ctx.lineTo(x + w / 2, y); ctx.stroke();
    ctx.restore();
  }

  // 竹：几竿带节的竹 + 个字叶
  function bamboo(ctx, x, y, h, ink, r) {
    ctx.save(); ctx.lineCap = 'round';
    for (let s = 0; s < 4; s++) {
      const bx = x + (s - 1.5) * h * 0.06 + (r() - 0.5) * h * 0.03, lean = (r() - 0.5) * 0.12, hh = h * lerp(0.7, 1, r());
      const segs = 7;
      for (let i = 0; i < segs; i++) {
        const y0 = y - hh * i / segs, y1 = y - hh * (i + 1) / segs + h * 0.006;
        ctx.strokeStyle = rgba(ink, 0.55 + 0.1 * s); ctx.lineWidth = h * 0.016;
        ctx.beginPath(); ctx.moveTo(bx + lean * (y - y0), y0); ctx.lineTo(bx + lean * (y - y1), y1); ctx.stroke();
      }
      for (let k = 0; k < 4; k++) {
        const ly = y - hh * lerp(0.45, 0.98, r()), lx = bx + lean * (y - ly);
        for (let j = 0; j < 4; j++) {
          const a = (r() - 0.5) * 1.4 + (j % 2 ? 0.5 : -0.5) + Math.PI / 2 * (r() < 0.5 ? 1 : -1) * 0.2, L = h * lerp(0.08, 0.14, r());
          ctx.fillStyle = rgba(ink, 0.6 + r() * 0.3);
          ctx.beginPath(); ctx.ellipse(lx + Math.cos(a) * L * 0.5, ly + Math.sin(a) * L * 0.3 + L * 0.2, L * 0.5, L * 0.09, a, 0, Math.PI * 2); ctx.fill();
        }
      }
    }
    ctx.restore();
  }

  // 垂柳（平原）：短干 + 垂下的细枝
  function willow(ctx, x, y, h, ink, r) {
    ctx.save(); ctx.lineCap = 'round';
    ctx.strokeStyle = rgba(ink, 0.7); ctx.lineWidth = h * 0.05;
    ctx.beginPath(); ctx.moveTo(x, y); ctx.quadraticCurveTo(x + h * 0.06, y - h * 0.4, x + h * 0.02, y - h * 0.62); ctx.stroke();
    for (let i = 0; i < 26; i++) {
      const sx = x + (r() - 0.5) * h * 0.6, sy = y - h * lerp(0.55, 0.8, r()), len = h * lerp(0.35, 0.65, r());
      ctx.strokeStyle = rgba(ink, 0.18 + r() * 0.25); ctx.lineWidth = Math.max(0.7, h * 0.008);
      ctx.beginPath(); ctx.moveTo(sx, sy); ctx.quadraticCurveTo(sx + (r() - 0.5) * h * 0.2, sy + len * 0.5, sx + (r() - 0.5) * h * 0.15, sy + len); ctx.stroke();
    }
    ctx.restore();
  }

  // 米点树丛（平原、江边的远树）：几株细干 + 横点叶
  function grove(ctx, x, y, h, ink, r) {
    ctx.save(); ctx.lineCap = 'round';
    const n = 3 + Math.floor(r() * 3);
    for (let i = 0; i < n; i++) {
      const tx = x + (r() - 0.5) * h * 0.9, th = h * lerp(0.6, 1, r());
      ctx.strokeStyle = rgba(ink, 0.5); ctx.lineWidth = Math.max(1, h * 0.022);
      ctx.beginPath(); ctx.moveTo(tx, y); ctx.quadraticCurveTo(tx + (r() - 0.5) * h * 0.1, y - th * 0.5, tx + (r() - 0.5) * h * 0.08, y - th * 0.75); ctx.stroke();
      for (let k = 0; k < 26; k++) {
        const a = r() * Math.PI * 2, rr = Math.sqrt(r()) * h * 0.26;
        ctx.fillStyle = rgba(ink, 0.16 + r() * 0.34);
        ctx.beginPath(); ctx.ellipse(tx + Math.cos(a) * rr * 1.25, y - th * 0.78 + Math.sin(a) * rr * 0.75, h * 0.05 * (0.6 + r()), h * 0.024 * (0.6 + r()), 0, 0, Math.PI * 2); ctx.fill();
      }
    }
    ctx.restore();
  }

  // 城垣与城楼（城墙地形，中景）
  function cityWall(ctx, x0, x1, y, h, ink, r, accent) {
    ctx.save();
    ctx.fillStyle = rgba(ink, 0.32);
    ctx.fillRect(x0, y - h, x1 - x0, h);
    ctx.fillStyle = rgba(ink, 0.5);
    for (let x = x0; x < x1; x += h * 0.35) ctx.fillRect(x, y - h - h * 0.14, h * 0.2, h * 0.14);   // 垛口
    ctx.strokeStyle = rgba(ink, 0.18); ctx.lineWidth = 1;
    for (let k = 1; k < 5; k++) { ctx.beginPath(); ctx.moveTo(x0, y - h * k / 5); ctx.lineTo(x1, y - h * k / 5 + (r() - 0.5) * 2); ctx.stroke(); }
    // 城楼：门洞 + 两层飞檐
    const cx = (x0 + x1) / 2, tw = h * 2.6;
    ctx.fillStyle = rgba(ink, 0.55); ctx.beginPath(); ctx.ellipse(cx, y, h * 0.32, h * 0.55, 0, Math.PI, 0); ctx.fill();
    const roof = (yy, w, rh) => {
      ctx.fillStyle = rgba(ink, 0.78);
      ctx.beginPath(); ctx.moveTo(cx - w * 0.62, yy); ctx.quadraticCurveTo(cx - w * 0.35, yy - rh * 0.25, cx - w * 0.3, yy - rh); ctx.lineTo(cx + w * 0.3, yy - rh);
      ctx.quadraticCurveTo(cx + w * 0.35, yy - rh * 0.25, cx + w * 0.62, yy); ctx.quadraticCurveTo(cx, yy - rh * 0.3, cx - w * 0.62, yy); ctx.fill();
    };
    ctx.fillStyle = rgba(ink, 0.4); ctx.fillRect(cx - tw * 0.4, y - h - h * 0.9, tw * 0.8, h * 0.9);
    roof(y - h - h * 0.85, tw * 1.15, h * 0.55);
    ctx.fillStyle = rgba(ink, 0.4); ctx.fillRect(cx - tw * 0.28, y - h - h * 1.75, tw * 0.56, h * 0.6);
    roof(y - h - h * 1.68, tw * 0.85, h * 0.5);
    // 旗
    for (const fx of [x0 + (x1 - x0) * 0.2, x1 - (x1 - x0) * 0.2]) {
      ctx.strokeStyle = rgba(ink, 0.7); ctx.lineWidth = 1.5; ctx.beginPath(); ctx.moveTo(fx, y - h); ctx.lineTo(fx, y - h * 2.2); ctx.stroke();
      ctx.fillStyle = accent; ctx.globalAlpha = 0.7; ctx.beginPath(); ctx.moveTo(fx, y - h * 2.2); ctx.lineTo(fx + h * 0.55, y - h * 2.05); ctx.lineTo(fx, y - h * 1.85); ctx.fill(); ctx.globalAlpha = 1;
    }
    ctx.restore();
  }

  // 江面（河川，中景下沿）：横向淡墨 + 水纹 + 一叶渔舟
  function river(ctx, W, y, h, ink, r) {
    ctx.save();
    const g = ctx.createLinearGradient(0, y, 0, y + h);
    g.addColorStop(0, rgba(ink, 0.0)); g.addColorStop(0.3, rgba(ink, 0.12)); g.addColorStop(1, rgba(ink, 0.04));
    ctx.fillStyle = g; ctx.fillRect(0, y, W, h);
    ctx.lineCap = 'round';
    for (let i = 0; i < W * 0.12; i++) {
      const x = r() * W, yy = y + h * (0.25 + r() * 0.7), L = lerp(10, 50, r());
      ctx.strokeStyle = rgba(ink, 0.12 + r() * 0.2); ctx.lineWidth = 1 + r();
      ctx.beginPath(); ctx.moveTo(x, yy); ctx.quadraticCurveTo(x + L * 0.5, yy - 2, x + L, yy); ctx.stroke();
    }
    // 渔舟与渔翁
    const bx = W * (0.56 + r() * 0.1), by = y + h * 0.45, bw = h * 1.2;
    ctx.fillStyle = rgba(ink, 0.8);
    ctx.beginPath(); ctx.moveTo(bx - bw / 2, by); ctx.quadraticCurveTo(bx, by + bw * 0.16, bx + bw / 2, by - bw * 0.04); ctx.quadraticCurveTo(bx, by + bw * 0.06, bx - bw / 2, by); ctx.fill();
    ctx.beginPath(); ctx.moveTo(bx - bw * 0.06, by - bw * 0.2); ctx.lineTo(bx + bw * 0.06, by - bw * 0.2); ctx.lineTo(bx, by - bw * 0.26); ctx.fill();
    ctx.fillRect(bx - bw * 0.02, by - bw * 0.2, bw * 0.04, bw * 0.18);
    ctx.strokeStyle = rgba(ink, 0.6); ctx.lineWidth = 1;
    ctx.beginPath(); ctx.moveTo(bx + bw * 0.03, by - bw * 0.12); ctx.lineTo(bx + bw * 0.5, by - bw * 0.42); ctx.stroke();
    ctx.restore();
  }

  // 宣纸：底色 + 纤维 + 水痕
  function paper(ctx, W, H, m, r, k) {
    k = k == null ? 1 : k;
    ctx.fillStyle = m.paper; ctx.fillRect(0, 0, W, H);
    for (let i = 0; i < W * H / 9000 * k; i++) {
      const x = r() * W, y = r() * H, rr = lerp(20, 140, r());
      const g = ctx.createRadialGradient(x, y, 0, x, y, rr);
      const dark = r() < 0.55;
      g.addColorStop(0, dark ? 'rgba(120,100,70,0.05)' : 'rgba(255,252,240,0.07)'); g.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.fillStyle = g; ctx.fillRect(x - rr, y - rr, rr * 2, rr * 2);
    }
    ctx.lineCap = 'round';
    for (let i = 0; i < W * H / 260 * k; i++) {
      const x = r() * W, y = r() * H, L = lerp(2, 9, r()), a = r() * Math.PI;
      ctx.strokeStyle = r() < 0.5 ? 'rgba(110,90,60,0.07)' : 'rgba(255,255,250,0.10)';
      ctx.lineWidth = 0.6;
      ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(x + Math.cos(a) * L, y + Math.sin(a) * L); ctx.stroke();
    }
  }

  // 日 / 月
  function sunMoon(ctx, x, y, rad, m) {
    ctx.save();
    if (m.sun === 'moon') {
      const g = ctx.createRadialGradient(x, y, rad * 0.9, x, y, rad * 3.2);
      g.addColorStop(0, 'rgba(250,248,236,0.35)'); g.addColorStop(1, 'rgba(250,248,236,0)');
      ctx.fillStyle = g; ctx.fillRect(x - rad * 3.2, y - rad * 3.2, rad * 6.4, rad * 6.4);
    }
    const g2 = ctx.createRadialGradient(x - rad * 0.2, y - rad * 0.2, rad * 0.1, x, y, rad);
    g2.addColorStop(0, m.sunCol + (m.sunA) + ')'); g2.addColorStop(0.85, m.sunCol + (m.sunA * 0.92) + ')'); g2.addColorStop(1, m.sunCol + '0)');
    ctx.fillStyle = g2; ctx.beginPath(); ctx.arc(x, y, rad, 0, Math.PI * 2); ctx.fill();
    ctx.restore();
  }

  // 雁行
  function geese(ctx, x, y, s, ink, r) {
    ctx.save(); ctx.lineCap = 'round';
    for (let i = 0; i < 7; i++) {
      const gx = x + i * s * 1.7 + (r() - 0.5) * s, gy = y + Math.abs(i - 3) * s * 0.7 + (r() - 0.5) * s * 0.4, w = s * (0.7 + r() * 0.4);
      ctx.strokeStyle = rgba(ink, 0.55); ctx.lineWidth = Math.max(1, s * 0.16);
      ctx.beginPath(); ctx.moveTo(gx - w, gy - w * 0.25); ctx.quadraticCurveTo(gx - w * 0.4, gy - w * 0.45, gx, gy); ctx.quadraticCurveTo(gx + w * 0.4, gy - w * 0.45, gx + w, gy - w * 0.25); ctx.stroke();
    }
    ctx.restore();
  }

  // 题款与朱印（毛笔字体载入后再画）
  const POEMS = ['大江东去浪淘尽', '一骑当千万夫莫敌', '青山依旧在几度夕阳红', '横槊赋诗气吞山河'];
  function inscription(ctx, x, y, size, ink, accent, text, seal) {
    ctx.save();
    ctx.fillStyle = rgba(ink, 0.78);
    ctx.font = size + 'px "SG Brush", "SG Kai", "STKaiti", "KaiTi", serif';
    ctx.textAlign = 'center'; ctx.textBaseline = 'top';
    const en = !!(SG.I18n && SG.I18n.isEn && SG.I18n.isEn());
    if (en) {   // 英文界面：译好的诗句横写两三行，印上刻首字母
      const words = SG.I18n.t(text).split(' '), lines = [''];
      for (const w of words) { const L = lines[lines.length - 1]; if (L && (L + ' ' + w).length > 14) lines.push(w); else lines[lines.length - 1] = L ? L + ' ' + w : w; }
      ctx.font = 'italic 600 ' + size * 0.62 + 'px "SG Name", "SG Latin", Georgia, serif';
      lines.forEach((l, i) => ctx.fillText(l, x - size * 0.6, y + i * size * 0.72));
      const q = size * 0.62, qx = x - size * 0.6 - q / 2, qy = y + lines.length * size * 0.72 + size * 0.2;
      ctx.fillStyle = accent; ctx.globalAlpha = 0.85; ctx.fillRect(qx, qy, q, q); ctx.globalAlpha = 1;
      ctx.fillStyle = 'rgba(245,236,220,0.92)'; ctx.font = '700 ' + q * 0.5 + 'px "SG Title", Georgia, serif';
      ctx.fillText('TK', qx + q / 2, qy + q * 0.26);
      ctx.restore();
      return;
    }
    const chars = Array.from(text), col = Math.ceil(chars.length / 2);
    chars.forEach((c, i) => { const cI = Math.floor(i / col), rI = i % col; ctx.fillText(c, x - cI * size * 1.15, y + rI * size * 1.08); });
    // 朱印：方印白文
    const sy = y + col * size * 1.08 + size * 0.4, ss = size * 1.1, sx = x - size * 0.55;
    ctx.fillStyle = accent; ctx.globalAlpha = 0.85;
    ctx.fillRect(sx, sy, ss, ss);
    ctx.globalAlpha = 1;
    ctx.fillStyle = 'rgba(245,236,220,0.92)';
    ctx.font = (ss * 0.42) + 'px "SG Brush", "SG Kai", serif';
    const s = Array.from(seal);
    // 印文自右列起读：右列 s0 s1，左列 s2 s3
    ctx.fillText(s[0] || '', sx + ss * 0.73, sy + ss * 0.07); ctx.fillText(s[1] || '', sx + ss * 0.73, sy + ss * 0.5);
    ctx.fillText(s[2] || '', sx + ss * 0.27, sy + ss * 0.07); ctx.fillText(s[3] || '', sx + ss * 0.27, sy + ss * 0.5);
    ctx.restore();
  }

  // ---------------------------------------------------------------- 画屏几何 --
  // 以原点为心、半径 R 的竖直弧面（φ ∈ [−A/2, A/2]，φ = 0 在 −Z 方向），y0 → y0 + H；u 沿弧、v 自下而上
  function arcGeometry(R, A, y0, H, segs) {
    const g = new THREE.BufferGeometry();
    const pos = [], uv = [], idx = [];
    for (let i = 0; i <= segs; i++) {
      const t = i / segs, ph = (t - 0.5) * A;
      const x = R * Math.sin(ph), z = -R * Math.cos(ph);
      pos.push(x, y0, z, x, y0 + H, z); uv.push(t, 0, t, 1);
      if (i < segs) { const a = i * 2; idx.push(a, a + 2, a + 1, a + 1, a + 2, a + 3); }
    }
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
    g.setIndex(idx);
    return g;
  }
  function freeCanvas(t) { const c = t && t.image; if (c && c.width > 1) { c.width = 1; c.height = 1; } }
  function texOf(cv) {
    const t = new THREE.CanvasTexture(cv);           // 游戏是 Gamma 工作流（色彩管理关闭）：贴图不标 sRGB
    t.anisotropy = 4;
    t.generateMipmaps = true;
    t.minFilter = THREE.LinearMipmapLinearFilter;
    return t;
  }

  // ---------------------------------------------------------------- 场地 --
  class InkStage {
    constructor(scene, info) {
      info = info || {};
      this.scene = scene;
      this.kind = KINDS.indexOf(info.kind) >= 0 ? info.kind : 'plain';
      this.moodId = MOODS[info.mood] ? info.mood : 'day';
      const m = this.m = MOODS[this.moodId];
      this.seed = (info.seed >>> 0) || 12345;
      this.lp = false; this.ink = true;
      this.torches = []; this.cheered = false; this.fighters = null;
      // 光照（DuelScreen 用 pal 建灯；lane = 尘土色：墨灰）
      this.pal = { hemiS: m.hemiS, hemiG: m.hemiG, hemiI: m.hemiI, key: m.key, keyI: m.keyI, rim: m.rim, rimI: m.rimI, lane: '#8a8276', fog: m.paper };
      this.root = new THREE.Group(); this.root.name = 'InkStage';
      scene.add(this.root);
      scene.background = new THREE.Color(m.paper);
      scene.fog = new THREE.Fog(new THREE.Color(m.paper), 70, 320);     // 画屏自己不受雾；地面自己往远处化成纸色
      this.disposables = [];
      const phone = !!SG.isTouch || (typeof innerWidth === 'number' && Math.min(innerWidth, innerHeight) < 520);
      this.q = phone ? 0.5 : 1;
      this.build();
    }
    mat(tex, opts) {
      const mt = new THREE.MeshBasicMaterial(Object.assign({ map: tex, transparent: true, depthWrite: false, fog: false, side: THREE.DoubleSide }, opts || {}));
      this.disposables.push(mt, tex);
      return mt;
    }
    layer(cv, R, A, y0, H, order, keep) {
      const g = arcGeometry(R, A * D2R, y0, H, 96);
      this.disposables.push(g);
      const tex = texOf(cv);
      if (!keep) tex.onUpdate = freeCanvas;            // 上传到显存后释放画布（大图，留着白占内存）
      const mesh = new THREE.Mesh(g, this.mat(tex));
      mesh.renderOrder = order; mesh.frustumCulled = false;
      this.root.add(mesh);
      return mesh;
    }
    // 画屏的高度按镜头算：长焦（描线 2D）只看得到地平线上 0°–5°，经典镜头 0°–10°（上面 4° 以外被顶栏盖住）——
    // 山的主体（不是被雾吃掉的山脚）要落在这一带。各层的贴图宽高按弧长 : 高度取，横竖每米像素一样（笔触不压扁）
    build() {
      const m = this.m, q = this.q, kind = this.kind, r = rng(this.seed);
      const ink = m.ink, far = m.far;
      const dims = (W, R, A, Hm) => { W = Math.round(W * q); const H = Math.round(W * Hm / (R * A * D2R)); return { W, H, ppm: W / (R * A * D2R) }; };
      const side = r() < 0.5 ? 1 : -1;                     // 主峰 / 日月偏哪一侧（近景古松在另一侧）
      // 1 天幕：纸、日月、雁、题款（R 190 · 170° · y −8 → 52）
      {
        const { W, H } = dims(4096, 190, 170, 60);
        const cv = canvas(W, H), ctx = cv.getContext('2d');
        paper(ctx, W, H, m, r, 0.8);
        const g = ctx.createLinearGradient(0, H * 0.4, 0, H);
        g.addColorStop(0, 'rgba(255,255,250,0)'); g.addColorStop(1, 'rgba(255,253,245,0.25)');
        ctx.fillStyle = g; ctx.fillRect(0, 0, W, H);
        // 仰角 e 度 → 画布 y（R 190，底边 y = −8，高 60）
        const yAt = e => H * (1 - (190 * Math.tan(e * D2R) + 8) / 60);
        const sx = W * (0.5 + side * lerp(0.025, 0.04, r()));
        const sunE = m.sun === 'moon' ? 5.2 : this.moodId === 'dusk' ? 2.2 : 4.4;
        sunMoon(ctx, sx, yAt(sunE), H * (this.moodId === 'dusk' ? 0.05 : 0.036), m);
        if (this.moodId !== 'moon') geese(ctx, W * (0.5 - side * lerp(0.01, 0.03, r())), yAt(7.2), H * 0.006, ink, r);
        this.skyMesh = this.layer(cv, 190, 170, -8, 60, 0, true);
        const poem = POEMS[Math.floor(r() * POEMS.length)];
        const drawText = () => {
          if (this.disposed) return;
          inscription(ctx, W * (0.5 - side * 0.058), yAt(8.6), Math.max(12, Math.round(H * 0.052)), ink, m.accent, poem, '霸王之印');
          const map = this.skyMesh.material.map;
          map.onUpdate = freeCanvas; map.needsUpdate = true;
        };
        try { if (document.fonts && document.fonts.load) document.fonts.load('40px "SG Brush"').then(drawText, drawText); else drawText(); } catch (e) { drawText(); }
      }
      // 2 远山：淡、偏蓝灰、软（R 150 · 150° · y −2 → 24）
      {
        const { W, H, ppm } = dims(6144, 150, 150, 26);
        const cv = canvas(W, H), ctx = cv.getContext('2d');
        const ridge = ridgeLine(W, r, { peaks: 18, hMin: 5 * ppm, hMax: 16 * ppm, sMin: 3 * ppm, sMax: 12 * ppm, pMin: 1.0, pMax: 1.5, nzAmp: 1.4 * ppm, nzScale: 3 * ppm, base: 2.2 * ppm });
        paintMountains(ctx, W, H, ridge, far, { wash: 0.24, ridgeInk: 0.26, band: 0.6 * ppm, soft: 1.5, cun: 0.35, cunDepth: 5 * ppm, cunLen: [0.4 * ppm, 1.6 * ppm], cunW: [0.8, 1.8], cunA: 0.2, lineA: 0.4, lineW: 1.1, dots: 0.03, dotR: 0.12 * ppm }, r);
        mistOut(ctx, W, H, { foot: 0.3, bands: 2, bandY: [0.45, 0.62] }, r);
        this.layer(cv, 150, 150, -2, 26, 1);
      }
      // 3 中景群山 + 松（R 80 · 140° · y −1.5 → 15.5）；主峰在画面中央偏一侧（长焦也看得到）；地形加景：城垣 / 江面 / 柳
      {
        const { W, H, ppm } = dims(8192, 80, 140, 17);
        const cv = canvas(W, H), ctx = cv.getContext('2d');
        const hK = kind === 'hill' ? 1.12 : kind === 'plain' || kind === 'river' ? 0.78 : kind === 'castle' ? 0.85 : 1;
        const hero = 0.5 + side * lerp(0.03, 0.045, r());
        const ridge = ridgeLine(W, r, { peaks: 12, centers: [hero, 0.5 - side * 0.06, 0.36, 0.3, 0.22, 0.14, 0.64, 0.7, 0.78, 0.86, 0.44, 0.56], hMin: 3.5 * ppm * hK, hMax: 11 * ppm * hK, sMin: 1.6 * ppm, sMax: 5.5 * ppm, pMin: 0.95, pMax: 1.45, nzAmp: 0.7 * ppm, nzScale: 1.8 * ppm, base: 1.2 * ppm });
        // 主峰：高、陡，压在两人身后偏一侧
        const hx = Math.round(hero * W), hh = 12.5 * ppm * hK, hs = 3.2 * ppm;
        for (let x = 0; x < W; x++) { const d = Math.abs(x - hx) / hs; ridge[x] = Math.max(ridge[x], hh * Math.exp(-Math.pow(d, 1.25)) + (ridge[x] - 1.2 * ppm) * 0.15); }
        paintMountains(ctx, W, H, ridge, ink, { wash: 0.3, ridgeInk: 0.5, band: 0.32 * ppm, soft: 1, cun: 1.3, cunDepth: 5 * ppm, cunLen: [0.25 * ppm, 0.9 * ppm], cunW: [1, 3], cunA: 0.36, lineA: 0.85, lineW: 1.7, dots: 0.1, dotR: 0.06 * ppm }, r);
        const nP = kind === 'forest' ? 70 : 28;
        for (let i = 0; i < nP; i++) { const x = Math.floor(lerp(0.05, 0.95, r()) * W); if (ridge[x] < 4 * ppm) continue; pine(ctx, x, H - ridge[x] + 0.15 * ppm, lerp(0.7, 1.4, r()) * ppm, ink, r); }
        if (kind === 'castle') cityWall(ctx, W * (0.5 - side * 0.1), W * (0.5 - side * 0.1) + W * 0.12 * -side, H * 0.9, 2.2 * ppm, ink, r, m.accent);
        mistOut(ctx, W, H, { foot: 0.22, bands: 2, bandY: [0.5, 0.7] }, r);
        if (kind === 'river') river(ctx, W, H * 0.8, H * 0.2, ink, r);
        if (kind === 'plain' || kind === 'river') for (let i = 0; i < (kind === 'plain' ? 8 : 4); i++) grove(ctx, W * lerp(0.28, 0.72, r()), H * lerp(0.9, 0.97, r()), lerp(2.2, 3.6, r()) * ppm, ink, r);
        this.layer(cv, 80, 140, -1.5, 17, 2);
      }
      // 4 近景：古松（一侧，枝向中间探）、怪石、竹（另一侧）——框住经典镜头的左右边（R 34 · 130° · y −0.6 → 14.4）
      {
        const { W, H } = dims(4096, 34, 130, 15);
        const cv = canvas(W, H), ctx = cv.getContext('2d');
        const at = deg => W * (0.5 + deg / 130);
        const pX = at(-side * 21), bX = at(side * 21);
        rock(ctx, pX - side * W * 0.018, H * 0.995, W * 0.07, H * 0.26, ink, r);
        rock(ctx, pX + side * W * 0.03, H * 0.995, W * 0.04, H * 0.13, ink, r);
        bigPine(ctx, pX, H * 0.97, H * 0.9, ink, r, side);
        rock(ctx, bX, H * 0.995, W * 0.06, H * 0.2, ink, r);
        if (kind !== 'castle') bamboo(ctx, bX + side * W * 0.02, H * 0.995, H * 0.75, ink, r);
        else rock(ctx, bX + side * W * 0.035, H * 0.995, W * 0.05, H * 0.3, ink, r);
        // 更外侧（环绕镜头转过去才看得到）
        for (const d of [-44, -34, 34, 44]) rock(ctx, at(d), H * 0.995, W * lerp(0.04, 0.08, r()), H * lerp(0.12, 0.28, r()), ink, r);
        if (kind === 'forest') for (const d of [-30, 30]) pine(ctx, at(d), H * 0.9, H * 0.6, ink, r);
        // 根部化入地面
        ctx.save(); ctx.globalCompositeOperation = 'destination-out';
        const g = ctx.createLinearGradient(0, H, 0, H * 0.9); g.addColorStop(0, 'rgba(0,0,0,0.9)'); g.addColorStop(1, 'rgba(0,0,0,0)');
        ctx.fillStyle = g; ctx.fillRect(0, 0, W, H); ctx.restore();
        this.layer(cv, 34, 130, -0.6, 15, 3);
      }
      this.buildGround();
      this.buildShadows();
      this.buildMist();
    }
    // 地面：宣纸平铺纹理 × 对决道的干笔与草点（大图）；自带雾
    buildGround() {
      const m = this.m, q = this.q, r = rng(this.seed + 7);
      const tW = Math.round(512 * Math.max(0.5, q));
      const tile = canvas(tW, tW), tc = tile.getContext('2d');
      paper(tc, tW, tW, m, r, 2.2);
      const tTex = new THREE.CanvasTexture(tile); tTex.wrapS = tTex.wrapT = THREE.RepeatWrapping; tTex.anisotropy = 4;
      const W = Math.round(2048 * q), H = Math.round(1024 * q);
      const cv = canvas(W, H), ctx = cv.getContext('2d');
      ctx.fillStyle = '#ffffff'; ctx.fillRect(0, 0, W, H);
      const ink = m.ink;
      // 平面坐标：x ∈ [−30, 30] → 0..W；z ∈ [−22, 8] → 0..H（z = 0 在 H × 22 / 30）
      const zx = x => (x + 30) / 60 * W, zz = z => (z + 22) / 30 * H;
      ctx.lineCap = 'round';
      // 对决道：横向干笔（中间淡、两缘浓）
      for (let i = 0; i < 520; i++) {
        const z = (r() - 0.5) * 5.2, x = lerp(-20, 20, r()), L = lerp(1.5, 6, r());
        const edge = Math.abs(z) / 2.6;
        ctx.strokeStyle = rgba(ink, (0.025 + 0.08 * edge * edge) * (0.5 + r()));
        ctx.lineWidth = lerp(2, 9, r()) * q;
        ctx.beginPath(); ctx.moveTo(zx(x), zz(z)); ctx.quadraticCurveTo(zx(x + L / 2), zz(z + (r() - 0.5) * 0.2), zx(x + L), zz(z + (r() - 0.5) * 0.15)); ctx.stroke();
      }
      // 道外：草点与短草（越远越淡）、碎石
      for (let i = 0; i < 1600; i++) {
        let z = lerp(-20, 7, r()); if (Math.abs(z) < 2.8) z += Math.sign(z || 1) * 2.8;
        const x = lerp(-28, 28, r()), far = clamp01((-z - 4) / 16);
        const a = 0.25 * (1 - far * 0.8) * (0.5 + r());
        ctx.strokeStyle = rgba(ink, a); ctx.lineWidth = lerp(1, 2.6, r()) * q;
        const px = zx(x), pz = zz(z), hgt = lerp(4, 14, r()) * q * (1 - far * 0.6);
        for (let k = 0; k < 3; k++) { ctx.beginPath(); ctx.moveTo(px + k * 2 * q, pz); ctx.quadraticCurveTo(px + k * 2 * q + (r() - 0.5) * hgt * 0.4, pz - hgt * 0.5, px + k * 2 * q + (r() - 0.5) * hgt * 0.7, pz - hgt); ctx.stroke(); }
      }
      for (let i = 0; i < 60; i++) {
        let z = lerp(-14, 6, r()); if (Math.abs(z) < 3) z += Math.sign(z || 1) * 3;
        const x = lerp(-24, 24, r()), px = zx(x), pz = zz(z), s = lerp(4, 14, r()) * q;
        ctx.strokeStyle = rgba(ink, 0.45); ctx.lineWidth = 1.4 * q; ctx.fillStyle = rgba(ink, 0.08);
        ctx.beginPath(); ctx.ellipse(px, pz, s, s * 0.45, 0, Math.PI, 0); ctx.closePath(); ctx.fill(); ctx.stroke();
      }
      const sTex = texOf(cv);
      // 地面比画好的那一块大得多（长焦 / 环绕镜头都看不到边）；干笔图只铺在 x ∈ [−30, 30]、z ∈ [−22, 8]，往远处化成纸色
      const geo = new THREE.PlaneGeometry(110, 80, 1, 1);
      geo.rotateX(-Math.PI / 2); geo.translate(0, 0, 5);
      const u = THREE.UniformsUtils.merge([THREE.UniformsLib.fog, { uTile: { value: null }, uStroke: { value: null }, uPaper: { value: new THREE.Color(m.paper) } }]);
      u.uTile.value = tTex; u.uStroke.value = sTex;      // merge 会复制贴图（复制品另行上传、释放不到）：合并之后再放进去
      const mat = new THREE.ShaderMaterial({
        uniforms: u, fog: true,
        vertexShader: `
          #include <fog_pars_vertex>
          varying vec2 vUv; varying vec2 vW;
          void main() { vUv = uv; vec4 wp = modelMatrix * vec4(position, 1.0); vW = wp.xz; vec4 mvPosition = viewMatrix * wp; gl_Position = projectionMatrix * mvPosition;
            #include <fog_vertex>
          }`,
        fragmentShader: `
          #include <common>
          #include <fog_pars_fragment>
          uniform sampler2D uTile; uniform sampler2D uStroke; uniform vec3 uPaper;
          varying vec2 vUv; varying vec2 vW;
          void main() {
            vec3 t = texture2D(uTile, vW * 0.22).rgb;
            vec2 su = vec2((vW.x + 30.0) / 60.0, 1.0 - (vW.y + 22.0) / 30.0);
            float inS = step(0.0, su.x) * step(su.x, 1.0) * step(0.0, su.y) * step(su.y, 1.0);
            vec3 s = mix(vec3(1.0), texture2D(uStroke, clamp(su, 0.0, 1.0)).rgb, inS);
            vec3 col = t * s;
            float far = 1.0 - smoothstep(-21.0, -7.0, vW.y);
            float side = smoothstep(20.0, 30.0, abs(vW.x));
            col = mix(col, uPaper, clamp(max(far, side), 0.0, 1.0));
            gl_FragColor = vec4(col, 1.0);
            #include <colorspace_fragment>
            #include <fog_fragment>
          }`,
      });
      this.disposables.push(geo, mat, tTex, sTex);
      const ground = new THREE.Mesh(geo, mat);
      ground.renderOrder = 4;
      this.root.add(ground);
      this.ground = ground;
      // 立体画风：接真实投影的透明地面
      const cg = new THREE.PlaneGeometry(40, 20); cg.rotateX(-Math.PI / 2);
      const cm = new THREE.ShadowMaterial({ color: new THREE.Color(m.ink[0] / 255, m.ink[1] / 255, m.ink[2] / 255), opacity: 0.34 });
      this.disposables.push(cg, cm);
      this.catcher = new THREE.Mesh(cg, cm);
      this.catcher.position.y = 0.002; this.catcher.receiveShadow = true; this.catcher.visible = false; this.catcher.renderOrder = 5;
      this.root.add(this.catcher);
    }
    // 人物脚下的墨影（径向晕染）
    buildShadows() {
      const S = 128, cv = canvas(S, S), ctx = cv.getContext('2d');
      const g = ctx.createRadialGradient(S / 2, S / 2, 0, S / 2, S / 2, S / 2);
      const ink = this.m.ink;
      g.addColorStop(0, rgba(ink, 0.55)); g.addColorStop(0.5, rgba(ink, 0.3)); g.addColorStop(1, rgba(ink, 0));
      ctx.fillStyle = g; ctx.fillRect(0, 0, S, S);
      const tex = texOf(cv), geo = new THREE.PlaneGeometry(1, 1); geo.rotateX(-Math.PI / 2);
      this.disposables.push(geo);
      this.blobs = [0, 1].map(() => { const b = new THREE.Mesh(geo, this.mat(tex, { side: THREE.FrontSide, fog: true })); b.renderOrder = 6; b.position.y = 0.01; this.root.add(b); return b; });
      this.blobMat = this.blobs[0].material;
    }
    // 漂移的雾团（纸色，柔边）
    buildMist() {
      const S = 256, cv = canvas(S, S / 2), ctx = cv.getContext('2d');
      const g = ctx.createRadialGradient(S / 2, S / 4, 0, S / 2, S / 4, S / 2);
      const p = new THREE.Color(this.m.paper), pc = [Math.round(p.r * 255), Math.round(p.g * 255), Math.round(p.b * 255)];
      g.addColorStop(0, rgba(pc, 0.75)); g.addColorStop(0.6, rgba(pc, 0.3)); g.addColorStop(1, rgba(pc, 0));
      ctx.save(); ctx.scale(1, 0.5); ctx.fillStyle = g; ctx.fillRect(0, 0, S, S); ctx.restore();
      const tex = texOf(cv), r = rng(this.seed + 3);
      this.mist = [];
      for (let i = 0; i < 5; i++) {
        const geo = new THREE.PlaneGeometry(1, 1); this.disposables.push(geo);
        const mesh = new THREE.Mesh(geo, this.mat(tex, { side: THREE.FrontSide }));
        const z = lerp(-74, -42, r()), w = lerp(26, 48, r());       // 近景石松（R 34）与中景山（R 80）之间
        mesh.scale.set(w, w * 0.2, 1);
        mesh.position.set(lerp(-40, 40, r()), lerp(0.5, 4, r()), z);
        mesh.renderOrder = 2.5;
        mesh.userData.v = lerp(0.25, 0.7, r()) * (r() < 0.5 ? -1 : 1);
        this.root.add(mesh); this.mist.push(mesh);
      }
    }
    setShadowCatcher(on) { if (this.catcher) this.catcher.visible = !!on; if (this.blobs) for (const b of this.blobs) b.visible = !on; }
    initMood(lights) {
      // 月夜：灯光偏冷；黄昏：主光偏暖；（DuelScreen 已用 pal 建灯）
      if (!lights) return;
      if (lights.key) lights.key.shadow.radius = 3;
    }
    update(t) {
      if (this.mist) for (const s of this.mist) { s.position.x += s.userData.v * 0.016; if (s.position.x > 46) s.position.x = -46; if (s.position.x < -46) s.position.x = 46; }
      if (this.fighters && this.blobs) {
        for (let i = 0; i < 2; i++) {
          const w = this.fighters[i], b = this.blobs[i];
          if (!w || !w.f) { b.visible = false; continue; }
          const f = w.f, air = Math.max(0, f.y || 0), k = 1 / (1 + air * 0.9);
          b.visible = !(this.catcher && this.catcher.visible);
          b.position.x = w.root ? w.root.position.x : f.x; b.position.z = 0.05;
          b.scale.set(1.5 * k, 1, 0.75 * k);
          b.material.opacity = 0.9 * k;
        }
      }
    }
    cheer() { this.cheered = true; }
    dispose() {
      if (this.disposed) return;
      this.disposed = true;
      if (this.root.parent) this.root.parent.remove(this.root);
      for (const d of this.disposables) { try { d.dispose(); } catch (e) { /* 忽略 */ } }
      this.disposables.length = 0;
    }
  }

  SG.DuelInk = {
    MOODS, KINDS,
    stage(scene, info) { return new InkStage(scene, info); },
    paint: { ridgeLine, paintMountains, mistOut, pine, bigPine, rock, bamboo, willow, grove, cityWall, river, paper, sunMoon, geese, inscription, rng },
    _InkStage: InkStage,
  };

  /* ========================================================================
     人物画风（试样）：同一套骨架与动作，换着色、墨线、镜头与动作的节拍
       ink2d   描线 2D   ：赛璐璐两阶明暗、冷色阴影、硬边逆光、粗墨线；长焦近乎正侧面（画面扁平如手绘）；动作按每秒 14 张「逐张」换画
       arena3d 立体擂台  ：高光、冷暖双色轮廓光、对比加强；镜头放低、斜 3/4 缓缓环绕；地面接真实投影
       gongbi  工笔重彩  ：柔和包裹光、靛青阴影、颜料略灰与纸色、边缘积色、颗粒；细褐墨线；中焦侧面
       classic 经典      ：原来的样子
     SG.DuelStyle.apply(screen, id) — DuelScreen 建好人物之后调用（可在比试中随时再调用切换）；screen 上会设
       camFovK（镜头距离的上下限按焦距放大）、camHook(cam, dt)（镜头最后一步的改动）、poseHook(w, adt)（逐张换画）
     ======================================================================== */
  const STYLES = {
    ink2d:   { name: '描线 2D', en: '2D line art', fov: 13, outline: { width: 4.4, color: [0.06, 0.045, 0.05] }, fps: 14 },
    arena3d: { name: '立体擂台', en: '3D arena', fov: 36, outline: { width: 1.1 }, orbit: true, catcher: true },
    gongbi:  { name: '工笔重彩', en: 'Gongbi painting', fov: 22, outline: { width: 1.7, color: [0.2, 0.1, 0.06] } },
    classic: { name: '经典', en: 'Classic', fov: 30 },
  };
  const ORDER = ['ink2d', 'arena3d', 'gongbi', 'classic'];

  // 着色器补丁：在 LP 片元着色器的固定锚点上换掉太阳的明暗曲线，并在自发光之后加一道画风处理
  const A_DECL = 'vec3 points = vec3( 0.0 );';
  const A_LOOP = 'float lpR = lpSunRamp( n, directionalLights[ i ].direction );';
  const A_POST = 'col = mix( col, emitAlb * ( 1.0 + lpMisc.x ), clamp( emission, 0.0, 1.0 ) );';
  const A_MAIN = 'void main() {';
  const GLSL = {
    ink2d: `
float sgRamp( vec3 n, vec3 l ) { float d = dot( n, l ); return 0.1 + 0.7 * smoothstep( -0.05, 0.05, d ) + 0.2 * smoothstep( 0.6, 0.68, d ); }
vec3 sgPost( vec3 col, vec3 alb, vec3 n, vec3 v, vec3 L, float R, vec3 C ) {
  float sh = 1.0 - smoothstep( 0.25, 0.45, R );
  col = mix( col, col * vec3( 0.7, 0.76, 1.04 ), sh * 0.7 );
  float ndv = clamp( dot( n, v ), 0.0, 1.0 );
  float rim = smoothstep( 0.66, 0.72, 1.0 - ndv ) * smoothstep( -0.35, 0.1, dot( n, L ) );
  col += C * alb * rim * 0.9;
  float lu = dot( col, LV_LUMA );
  return max( lu + ( col - lu ) * 1.2, 0.0 );
}`,
    arena3d: `
float sgRamp( vec3 n, vec3 l ) { float d = dot( n, l ); return 0.9 * clamp( d, 0.0, 1.0 ) + 0.1 * clamp( ( d + 0.4 ) / 1.4, 0.0, 1.0 ); }
vec3 sgPost( vec3 col, vec3 alb, vec3 n, vec3 v, vec3 L, float R, vec3 C ) {
  vec3 h = normalize( L + v );
  float sp = pow( max( dot( n, h ), 0.0 ), 42.0 ) * step( 0.0, dot( n, L ) );
  col += C * sp * ( 0.12 + 0.5 * clamp( dot( alb, LV_LUMA ) * 3.0, 0.0, 1.0 ) );
  float fr = pow( 1.0 - clamp( dot( n, v ), 0.0, 1.0 ), 3.0 );
  col += fr * mix( vec3( 0.22, 0.4, 0.85 ), vec3( 1.0, 0.6, 0.28 ), smoothstep( -0.25, 0.25, n.x ) ) * 0.42;
  return pow( max( col, 0.0 ), vec3( 1.1 ) ) * 1.05;
}`,
    gongbi: `
float sgHash( vec2 p ) { return fract( sin( dot( p, vec2( 12.9898, 78.233 ) ) ) * 43758.5453 ); }
float sgNoise( vec2 p ) { vec2 i = floor( p ), f = fract( p ); f = f * f * ( 3.0 - 2.0 * f );
  return mix( mix( sgHash( i ), sgHash( i + vec2( 1.0, 0.0 ) ), f.x ), mix( sgHash( i + vec2( 0.0, 1.0 ) ), sgHash( i + vec2( 1.0, 1.0 ) ), f.x ), f.y ); }
float sgRamp( vec3 n, vec3 l ) { return clamp( ( dot( n, l ) + 1.0 ) / 2.0, 0.0, 1.0 ); }
vec3 sgPost( vec3 col, vec3 alb, vec3 n, vec3 v, vec3 L, float R, vec3 C ) {
  // 平涂为主：明暗压扁（往固有色靠），阴影偏靛青
  float lu0 = dot( col, LV_LUMA );
  col = mix( col, alb * max( lu0 / max( dot( alb, LV_LUMA ), 0.02 ), 0.0 ) * 0.5 + col * 0.5, 0.5 );
  col = mix( col, col * vec3( 0.62, 0.7, 1.0 ), ( 1.0 - R ) * 0.8 );
  // 矿物颜料：略灰、偏暖，底下透出绢 / 纸色
  float lu = dot( col, LV_LUMA );
  col = mix( vec3( lu ), col, 0.74 ) * vec3( 1.0, 0.97, 0.9 );
  col = mix( col, sgPaper * clamp( lu * 1.8, 0.25, 1.0 ), 0.2 );
  // 积色：轮廓内侧颜色沉下去（渲染的「晕」）；颜料的斑驳与颗粒
  float ndv = clamp( dot( n, v ), 0.0, 1.0 );
  col *= 1.0 - 0.4 * pow( 1.0 - ndv, 2.0 );
  vec2 fc = gl_FragCoord.xy;
  float mt = 0.55 * sgNoise( fc / 28.0 ) + 0.3 * sgNoise( fc / 9.0 + 13.0 ) + 0.15 * sgHash( floor( fc * 0.5 ) );
  col *= 0.86 + 0.26 * mt;
  // 描金：受光一侧的边缘一线淡金
  col += vec3( 0.85, 0.6, 0.24 ) * pow( 1.0 - ndv, 6.0 ) * 0.22 * R;
  return col;
}`,
  };
  function styleFrag(fs, id) {
    for (const a of [A_DECL, A_LOOP, A_POST, A_MAIN]) if (fs.indexOf(a) < 0) throw new Error('SG.DuelStyle：LP 着色器的锚点不在了（' + a + '）');
    return fs
      .replace(A_MAIN, 'uniform vec3 sgPaper;\n' + GLSL[id] + '\n' + A_MAIN)
      .replace(A_DECL, A_DECL + '\n  vec3 sgL = vec3( 0.0, 1.0, 0.0 ); float sgR = 1.0; vec3 sgC = vec3( 1.0 );')
      .replace(A_LOOP, 'float lpR = sgRamp( n, directionalLights[ i ].direction );\n      #if UNROLLED_LOOP_INDEX == 0\n        sgL = directionalLights[ i ].direction; sgR = lpR; sgC = lpDc;\n      #endif')
      .replace(A_POST, A_POST + '\n  col = sgPost( col, albedo, n, viewDir, sgL, sgR, sgC );');
  }
  const MATC = new Map();
  function styledMat(base, id) {
    const key = base.uuid + ':' + id;
    let m = MATC.get(key);
    if (m) return m;
    const LP = SG.LP, G = LP.globals || {};
    const u = THREE.UniformsUtils.clone(base.uniforms);
    for (const k in G) if (k in u) u[k] = G[k];
    for (const k in u) { const b = base.uniforms[k]; if (b && b.value && b.value.isTexture) u[k] = b; }   // 贴图共用原件（clone 会复制贴图）
    const pc = new THREE.Color('#EFE6D2');                // 宣纸色（色彩管理关闭：取到的是 sRGB 值，转成线性给 LP 着色器）
    u.sgPaper = { value: new THREE.Vector3(Math.pow(pc.r, 2.2), Math.pow(pc.g, 2.2), Math.pow(pc.b, 2.2)) };
    m = new THREE.ShaderMaterial({ uniforms: u, vertexShader: base.vertexShader, fragmentShader: styleFrag(base.fragmentShader, id), lights: base.lights, fog: base.fog, vertexColors: base.vertexColors, side: base.side, transparent: base.transparent, depthWrite: base.depthWrite });
    m.defines = Object.assign({}, base.defines || {});
    m.name = 'SG.DuelStyle.' + id;
    // 外观（受击闪光等，LP.setLook）照常：lpBase 相同；lpOpts.material 让它不去换「溶解」的孪生材质
    m.userData = { lpKind: 'lit', lpBase: base.userData.lpBase, lpOpts: Object.assign({}, base.userData.lpOpts || {}, { material: true }), lpFade: !!base.userData.lpFade };
    MATC.set(key, m);
    return m;
  }
  function eachMesh(w, fn) {
    const seen = new Set();
    const visit = o => o.traverse(x => { if (x.isMesh && !seen.has(x)) { seen.add(x); fn(x); } });
    if (w.root) visit(w.root);
    for (const e of w.extra || []) if (e && e.traverse) visit(e);
  }
  function styleWarrior(w, id) {
    const S = STYLES[id];
    eachMesh(w, o => {
      const ud = o.userData;
      const cur = o.material;
      if (!cur || !cur.userData) return;
      if (!ud.sgBaseMat) {
        if (cur.userData.lpKind !== 'lit' && cur.userData.lpKind !== 'outline') return;
        ud.sgBaseMat = cur;
      }
      const base = ud.sgBaseMat;
      if (id === 'classic') { o.material = base; return; }
      if (base.userData.lpKind === 'outline') {
        const oo = S.outline || {};
        o.material = SG.LP.outlineMaterial(Object.assign({}, base.userData.lpOpts || {}, { width: oo.width != null ? oo.width : base.userData.lpBase.width, color: oo.color || base.userData.lpBase.ink }));
      } else {
        try { o.material = styledMat(base, id); } catch (e) { console.warn(e); o.material = base; }
      }
    });
    w._sgStep = null;
  }

  // 逐张换画（描线 2D）：两张「画」之间把骨架停在上一张；招式一换（新的动作）立刻换画，出招不迟
  function stepPose(w, adt, fps) {
    const B = w.bones;
    if (!B) return;
    let st = w._sgStep;
    if (!st) st = w._sgStep = { acc: 1e9, key: null, q: B.map(b => b.quaternion.clone()), p: B.map(b => b.position.clone()) };
    st.acc += adt;
    if (st.acc >= 1 / fps || w.key !== st.key) {
      st.acc = st.acc >= 1 / fps ? st.acc % (1 / fps) : 0; st.key = w.key;
      for (let i = 0; i < B.length; i++) { st.q[i].copy(B[i].quaternion); st.p[i].copy(B[i].position); }
    } else {
      for (let i = 0; i < B.length; i++) { B[i].quaternion.copy(st.q[i]); B[i].position.copy(st.p[i]); }
    }
  }

  // 斜 3/4 环绕镜头（立体擂台）：绕注视点转约 17°（缓缓摆动），机位放低
  function orbitCam(scr, cam, dt) {
    const o = scr._sgOrb || (scr._sgOrb = { t: 0 });
    o.t += dt;
    const yaw = 0.22 + 0.05 * Math.sin(o.t * 0.21);
    const tx = scr.camLook.x, ty = scr.camLook.y + 0.12;
    const dx = cam.position.x - tx, dz = cam.position.z;
    const c = Math.cos(yaw), s = Math.sin(yaw);
    cam.position.x = tx + dx * c + dz * s;
    cam.position.z = -dx * s + dz * c;
    cam.position.y = ty + (cam.position.y - ty) * 0.55;
    cam.lookAt(tx, ty, 0);
  }

  const DuelStyle = {
    STYLES, ORDER,
    norm(id) { return STYLES[id] ? id : 'ink2d'; },
    next(id) { return ORDER[(ORDER.indexOf(DuelStyle.norm(id)) + 1) % ORDER.length]; },
    label(id) { return STYLES[DuelStyle.norm(id)].name; },
    apply(scr, id) {
      id = DuelStyle.norm(id);
      const S = STYLES[id];
      scr.styleId = id;
      for (const w of scr.war || []) styleWarrior(w, id);
      const cam = scr.camera;
      if (cam) { cam.fov = S.fov; cam.updateProjectionMatrix(); }
      scr.camFovK = Math.tan(15 * D2R) / Math.tan(S.fov / 2 * D2R);
      scr.camHook = S.orbit ? (c, dt) => orbitCam(scr, c, dt) : null;
      scr.poseHook = S.fps ? (w, adt) => stepPose(w, adt, S.fps) : null;
      if (scr.arena && scr.arena.setShadowCatcher) scr.arena.setShadowCatcher(!!S.catcher);
      scr.snapCam = true;
      return id;
    },
    // 单个人物（不在单挑画面里：头像、测试页）换画风；root = fig.root
    styleFigure(fig, id) { styleWarrior({ root: fig.root || fig }, DuelStyle.norm(id)); return fig; },
    _styleFrag: styleFrag,
  };
  SG.DuelStyle = DuelStyle;
})();
