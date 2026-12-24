'use strict';
/* ==========================================================================
   三国志-霸王的世界 · 网页版 · 画里的人（SG.PaintChar）

   活水墨的头像与立绘。头像是普通的小图（<img>），用到哪位取哪位；立绘是一张图加一张很小的「哪里会动」的图：
   一个矩形、每个像素取两次图，衣带须发随风走，脸、甲、兵器不动。画完一帧不到一毫秒，比原来的三维立像省得多。
   还没有画的人照旧用代码画的头像与三维立像（js/portrait.js、js/character-screen.js）。

   SG.PaintChar.has(gen 或姓名)          有没有画
     .face(gen, 像素)  → 头像的地址 | null（小的一张裁得更近）
     .stage(host)      → { el, show(gen) → Promise<bool>, puff(), dispose() }   立绘；几处同时要时只有最上面的一处在画
     .preload(gen)     先取好立绘
     .putFace(名, 图)    合并发布时头像的登记
     .put(key, 图, 动图)                 画稿登记（art/ch/<key>.js；file:// 下 WebGL 只能这样取图）
   画稿：art/ch/<key>-s.webp（176）<key>-f.webp（512）<key>.js（800 × 1200）。三维与战场小人的设定稿在 design-v4/characters/。
   ========================================================================== */
(function () {
  const SG = window.SG;
  if (!SG || typeof document === 'undefined') return;
  // 姓名 → 画稿
  const WHO = {
    刘备: 'liubei', 关羽: 'guanyu', 张飞: 'zhangfei', 赵云: 'zhaoyun', 诸葛亮: 'zhugeliang', 马超: 'machao', 黄忠: 'huangzhong', 魏延: 'weiyan', 庞统: 'pangtong', 法正: 'fazheng', 徐庶: 'xushu',
    姜维: 'jiangwei', 简雍: 'jianyong', 孙乾: 'sunqian', 糜竺: 'mizhu', 糜芳: 'mifang', 严颜: 'yanyan', 马岱: 'madai', 关平: 'guanping', 周仓: 'zhoucang', 王平: 'wangping', 蒋琬: 'jiangwan',
    马良: 'maliang', 马谡: 'masu', 黄权: 'huangquan', 吴懿: 'wuyi', 孟达: 'mengda', 刘巴: 'liuba', 霍峻: 'huojun', 沙摩柯: 'shamoke', 许靖: 'xujing', 赖恭: 'laigong', 许慈: 'xuci',
    // 各地先画的二十六位（每地两位），重画后同名替换
    吕布: 'lubu', 孙权: 'sunquan', 故国川王: 'gogukcheon', 乙巴素: 'eulpaso', 卑弥呼: 'himiko', 日本武尊: 'yamatotakeru', 轲比能: 'kebineng', 蔡琰: 'caiyan', 安归伽: 'amgoka', 萨迦罗: 'sakara', 赵氏贞: 'trieu',
    范师蔓: 'fanshiman', 胡维色迦: 'huvishka', 鲁德拉布提: 'rudrabhuti', 迦梨迦罗: 'karikala', 龙树: 'nagarjuna', 阿尔达希尔: 'ardashir', 卡尔提尔: 'kartir', 沙伊鲁姆: 'shairum', 巴戴桑: 'bardaisan', 加达拉特: 'gadarat', 阿曼哈利卡: 'amanikhalika',
    塞维鲁: 'severus', 芝诺比娅: 'zenobia', 芬恩: 'fionn', 瓦卢布尔格: 'waluburg',
    // 早先试画的五位魏将，同样等着重画
    曹操: 'caocao', 典韦: 'dianwei', 张辽: 'zhangliao', 夏侯惇: 'xiahoudun', 司马懿: 'simayi',
  };
  const ROOT = 'art/ch/', store = new Map(), files = new Map(), reduced = () => { try { return matchMedia('(prefers-reduced-motion: reduce)').matches || !!(SG.Motion && SG.Motion.reduced); } catch (e) { return false; } };
  const keyOf = g => WHO[typeof g === 'string' ? g : g && g.name] || null;
  function load(key) {
    if (!files.has(key)) files.set(key, new Promise((ok, no) => {
      const s = document.createElement('script'); s.src = ROOT + key + '.js'; s.async = true;
      s.onload = () => { s.remove(); store.has(key) ? ok(store.get(key)) : no(new Error(key)); }; s.onerror = () => { s.remove(); files.delete(key); no(new Error(key)); };
      document.head.appendChild(s);
    }));
    return files.get(key);
  }
  // 有的发布方式限制文件数：头像几十张并成一份（SG.BUNDLE = { 原路径: 合并后的路径 }）。没到之前先放一格空白或小图，到了再换上
  const pics = new Map(), packs = new Set(), BLANK = 'data:image/gif;base64,R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7';
  const settle = () => { for (const i of document.querySelectorAll('img[src*="#ch-"]')) { const u = i.getAttribute('src'), p = pics.get(u.slice(u.lastIndexOf('#ch-') + 4)); if (p) i.src = p; } };
  function pack(p) {
    if (packs.has(p)) return; packs.add(p);
    const s = document.createElement('script'); s.src = p + '.js'; s.async = true;
    s.onload = () => { s.remove(); for (const t of [0, 60, 400, 2000]) setTimeout(settle, t); }; s.onerror = () => { s.remove(); setTimeout(() => packs.delete(p), 1500); };
    document.head.appendChild(s);
  }
  function faceUrl(k, big) {
    const n = k + (big ? '-f' : '-s'), b = SG.BUNDLE && SG.BUNDLE[ROOT + n]; if (!b) return ROOT + n + '.webp';
    if (pics.has(n)) return pics.get(n);
    pack(b); if (big && !pics.has(k + '-s')) faceUrl(k, false);
    return (pics.get(k + '-s') || BLANK) + '#ch-' + n;
  }
  const bytes = u => { const s = atob(u.slice(u.indexOf(',') + 1)), a = new Uint8Array(s.length); for (let i = 0; i < a.length; i++) a[i] = s.charCodeAt(i); return new Blob([a], { type: 'image/webp' }); };

  // ------------------------------------------------------------- 一块共用的画布 --
  const VS = 'attribute vec2 p;varying vec2 v;void main(){v=vec2(p.x*.5+.5,.5-p.y*.5);gl_Position=vec4(p,0.,1.);}';
  const FS = `precision highp float;varying vec2 v;uniform sampler2D T,W;uniform float t,a,k;
float h(vec2 p){p=fract(p*vec2(123.34,456.21));p+=dot(p,p+45.32);return fract(p.x*p.y);}
float n(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(h(i),h(i+vec2(1.,0.)),f.x),mix(h(i+vec2(0.,1.)),h(i+vec2(1.,1.)),f.x),f.y);}
void main(){
  float m=texture2D(W,v).r*k;
  vec2 u=v+vec2(sin(v.y*8.-t*2.+v.x*5.)*.0125+sin(v.y*21.-t*3.3)*.0035,sin(v.x*10.-t*2.4+v.y*4.)*.0105+sin(v.x*24.-t*3.8)*.003)*m;
  vec4 c=texture2D(T,u,-.4);
  if(a<1.){float r=n(u*vec2(7.,10.))*.5+n(u*vec2(24.,34.))*.22+distance(u,vec2(.48,.45))*.75,z=a*1.5,s=1.-smoothstep(z-.10,z,r),i=1.-smoothstep(z-.42,z-.02,r);
    vec3 ink=vec3(.05,.045,.04)*c.a+vec3(dot(c.rgb,vec3(.33))*.25);c=vec4(mix(ink,c.rgb,i),c.a)*s;}
  gl_FragColor=c;}`;
  let G = null, raf = 0, last = 0, slow = 0, skip = 0;
  const stack = [];
  function gl() {
    if (G) return G.lost ? null : G;
    const cv = document.createElement('canvas'); cv.className = 'sg-pch';
    const O = { alpha: true, premultipliedAlpha: true, antialias: false, depth: false, stencil: false, powerPreference: 'low-power' };
    let g = null, two = true; try { g = cv.getContext('webgl2', O); if (!g) { two = false; g = cv.getContext('webgl', O); } } catch (e) { g = null; }
    if (!g) { G = { lost: true }; return null; }
    const sh = (t, s) => { const x = g.createShader(t); g.shaderSource(x, s); g.compileShader(x); return x; }, pr = g.createProgram();
    g.attachShader(pr, sh(g.VERTEX_SHADER, VS)); g.attachShader(pr, sh(g.FRAGMENT_SHADER, FS)); g.linkProgram(pr);
    if (!g.getProgramParameter(pr, g.LINK_STATUS)) { console.warn(g.getProgramInfoLog(pr)); G = { lost: true }; return null; }
    g.useProgram(pr); g.bindBuffer(g.ARRAY_BUFFER, g.createBuffer()); g.bufferData(g.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), g.STATIC_DRAW);
    const l = g.getAttribLocation(pr, 'p'); g.enableVertexAttribArray(l); g.vertexAttribPointer(l, 2, g.FLOAT, false, 0, 0);
    const U = {}; for (const n of ['T', 'W', 't', 'a', 'k']) U[n] = g.getUniformLocation(pr, n); g.uniform1i(U.T, 0); g.uniform1i(U.W, 1); g.clearColor(0, 0, 0, 0);
    G = { cv, g, U, two, tex: new Map(), lost: false };
    cv.addEventListener('webglcontextlost', e => { e.preventDefault(); for (const s of stack) s._img(); G = null; });
    return G;
  }
  async function texture(key) {
    const d = await load(key), R = gl(); if (!R) return null;
    if (R.tex.has(key)) { const x = R.tex.get(key); R.tex.delete(key); R.tex.set(key, x); return x; }
    const [b, w] = await Promise.all([createImageBitmap(bytes(d.pic), { premultiplyAlpha: 'premultiply', colorSpaceConversion: 'none' }), createImageBitmap(bytes(d.move), { colorSpaceConversion: 'none' })]);
    if (!G || G !== R) return null;
    if (R.tex.has(key)) return R.tex.get(key);
    const g = R.g, up = (i, bm, f) => { const x = g.createTexture(); g.activeTexture(g.TEXTURE0 + i); g.bindTexture(g.TEXTURE_2D, x); g.texImage2D(g.TEXTURE_2D, 0, f, f, g.UNSIGNED_BYTE, bm); for (const [a, v] of [[g.TEXTURE_WRAP_S, g.CLAMP_TO_EDGE], [g.TEXTURE_WRAP_T, g.CLAMP_TO_EDGE], [g.TEXTURE_MIN_FILTER, R.two && !i ? g.LINEAR_MIPMAP_LINEAR : g.LINEAR], [g.TEXTURE_MAG_FILTER, g.LINEAR]]) g.texParameteri(g.TEXTURE_2D, a, v); if (R.two && !i) g.generateMipmap(g.TEXTURE_2D); return x; };
    const x = { p: up(0, b, g.RGBA), m: up(1, w, g.RGB), r: b.width / b.height, w: b.width, h: b.height }; b.close(); w.close();
    R.tex.set(key, x);
    // 只留最近的六位，显存不涨
    if (R.tex.size > 6) { const k0 = R.tex.keys().next().value, o = R.tex.get(k0); g.deleteTexture(o.p); g.deleteTexture(o.m); R.tex.delete(k0); }
    return x;
  }
  const now = () => performance.now();
  function frame(ts) {
    raf = 0;
    const s = stack[stack.length - 1]; if (!s || !G || G.lost) return;
    if (!s.host.isConnected) { s.dispose(); return kick(); }
    raf = requestAnimationFrame(frame);
    if (document.hidden) return;
    // 机器吃力时隔一帧画一次
    const dt = ts - last; last = ts; if (dt > 0 && dt < 400) slow += ((dt > 24 ? 1 : 0) - slow) * 0.04;
    if (slow > 0.5 && (skip ^= 1) && s.a >= 1) return;
    s._draw(ts);
  }
  function kick() { if (!raf && stack.length && G && !G.lost) { last = now(); raf = requestAnimationFrame(frame); } }

  // 头像没取到：过一会儿再取一次，还不行就留空，不露破图
  document.addEventListener('error', e => {
    const i = e.target; if (!i || i.tagName !== 'IMG' || (i.getAttribute('src') || '').indexOf(ROOT) !== 0) return;
    i.style.visibility = 'hidden'; if (i._again) return; i._again = 1;
    setTimeout(() => { const u = i.getAttribute('src'); i.onload = () => { i.style.visibility = ''; }; i.src = u.split('?')[0] + '?2'; }, 1500);
  }, true);

  const api = SG.PaintChar = {
    WHO, put(key, pic, move) { store.set(key, { pic, move }); }, putFace(name, pic) { pics.set(name, pic); },
    key: keyOf, has(g) { return !!keyOf(g) && !SG.noPaintChar; },
    face(g, px) { const k = api.has(g) && keyOf(g); return k ? faceUrl(k, px > 176) : null; },
    preload(g) { const k = api.has(g) && keyOf(g); return k ? load(k).catch(() => null) : Promise.resolve(null); },
    stage(host) {
      const el = document.createElement('div'); el.className = 'sg-pch-box'; host.insertBefore(el, host.firstChild);
      const s = {
        host, el, key: null, x: null, a: 1, t0: 0, gone: false,
        async show(gen) {
          const key = keyOf(gen); if (!key) return false;
          if (key === s.key) return true;
          s.key = key; let x = null;
          try { x = await texture(key); } catch (e) { x = null; }
          if (s.gone || s.key !== key) return true;
          s.x = x; if (!x) return s._img();
          el.style.setProperty('--r', x.r); s.puff(); s._top(); return true;
        },
        // 没有 WebGL：一张不动的画
        _img() { const d = store.get(s.key); if (!d) return false; el.innerHTML = ''; const i = new Image(); i.alt = ''; i.src = d.pic; el.appendChild(i); return true; },
        puff() { s.t0 = now(); s.a = reduced() ? 1 : 0; },
        _top() { const i = stack.indexOf(s); if (i < 0 || i !== stack.length - 1) { if (i >= 0) stack.splice(i, 1); stack.push(s); } if (G && !G.lost && G.cv.parentNode !== el) { el.innerHTML = ''; el.appendChild(G.cv); } if (reduced()) s._draw(0); else kick(); },
        _draw(ts) {
          const R = G, x = s.x; if (!R || R.lost || !x) return;
          const g = R.g, bw = R.cv.clientWidth, bh = R.cv.clientHeight; if (bw < 4 || bh < 4) return;
          const k = Math.min(devicePixelRatio || 1, 2, x.h / bh), w = Math.round(bw * k), h = Math.round(bh * k);
          if (R.cv.width !== w || R.cv.height !== h) { R.cv.width = w; R.cv.height = h; }
          if (s.a < 1) s.a = Math.min(1, (now() - s.t0) / 900);
          g.viewport(0, 0, w, h); g.activeTexture(g.TEXTURE0); g.bindTexture(g.TEXTURE_2D, x.p); g.activeTexture(g.TEXTURE1); g.bindTexture(g.TEXTURE_2D, x.m);
          g.uniform1f(R.U.t, ts / 1000 % 3600); g.uniform1f(R.U.a, s.a); g.uniform1f(R.U.k, reduced() ? 0 : 1); g.clear(g.COLOR_BUFFER_BIT); g.drawArrays(g.TRIANGLE_STRIP, 0, 4);
        },
        dispose() {
          if (s.gone) return; s.gone = true; const i = stack.indexOf(s), top = i === stack.length - 1; if (i >= 0) stack.splice(i, 1);
          el.remove(); if (top && stack.length) stack[stack.length - 1]._top(); else if (!stack.length && raf) { cancelAnimationFrame(raf); raf = 0; }
        },
      };
      return s;
    },
    get stats() { return { slow, stages: stack.length, textures: G && G.tex ? G.tex.size : 0 }; },
  };
})();
