/* ==== js/music.js ==== */
'use strict';
/* ==========================================================================
   背景音乐引擎（第二版）· SG.Music
   全新创作的乐曲，按原作《三国志II 霸王的大陆》的气质（英雄、苍茫、五声调式），
   用程序合成的现代民乐 / 管弦乐音色实时演奏。不使用任何音频文件。

   文件：
     js/music.js        引擎：记谱解析、编曲时间线、前瞻调度器、采样缓存、混音总线
     js/music-inst.js   乐器：拨弦（Karplus-Strong）、打击（模态合成）、弓弦 / 吹管 / 铜管 / 垫音（实时振荡器）
     js/music-han.js    汉地曲目：title map battle battle-defend clash duel victory defeat ending council
     js/music-world.js  各地域变奏：map@<文化> battle@<文化>

   公开接口
     SG.Music.add(key, piece)           注册乐曲（key 如 'map'、'battle@wa'）
     SG.Music.get(key) / keys()         取乐曲 / 全部 key
     SG.Music.resolve(kind, culture)    → 实际播放的 key（有地域变奏用变奏，否则回退汉地）
     SG.Music.defineInst(name, def)     注册乐器（music-inst.js 使用）
     SG.Music.compile(key)              → 编译结果 { sections, form, errors, ... }（带缓存）
     SG.Music.validate(key)             → 记谱错误列表（小节长度不符、未知声部 / 乐器……）
     SG.Music.prepare(key)              → Promise：分片预渲染该曲需要的采样（每片 ≤ 8ms，不卡主线程）
     SG.Music.variant(key, { transpose, bpm }) → 派生曲目 key（移调 / 改速；不列入 keys()）
     SG.Music.tonic(key)                → 主音音级 0..11
     new SG.Music.Engine(ctx, dest, opts)
        .play(key, { fade, fadeIn, overlay, sync, grid, duck })
                                        旧曲目淡出（约 0.8 秒），新曲目默认直接进入（乐曲可写 fadeIn）；
                                        overlay = 叠加短曲（压低主曲，与主曲目请求互不作废），
                                        sync = 对齐主曲目的下一拍；返回 Promise<boolean>（false = 被后来的请求取代）
        .mainInfo() → { key, bpm, meter, tonicPc }   .nextBeat(after, grid)
        .stop(fade)  .duck(level, sec)  .setVolume(v)  .tick()（实时模式由定时器自动调用）
        .scheduleUntil(t)               离线渲染时一次排程到 t 秒
        .onEnded = key => {}            非循环曲（胜利 / 战败 / 冲锋乐句）结束时回调
     SG.Music.renderOffline(key, sec, opts) → Promise<{ buffer, ms, peak, rms, nan, ... }>（测试页用）

   ------------------------------------------------------------------------
   记谱法（简谱，按小节书写；每个声部一行字符串，空白分隔记号）
   ------------------------------------------------------------------------
   乐曲  { key:'D'（1=D）, oct:4（“1”所在八度，默认 4 → D4）, bpm, meter:4（每小节拍数）,
           scale:'1 2 3 5 6'（本调式音阶，供装饰音 / 刮奏取音）, cents:{ 'b3': -30 }（可选微分音）,
           voices:{ 声部:{ inst, oct, gain, pan, rev } }, kit:{ 鼓谱轨:{ inst, art, gain, pan, note } },
           pats:{ 节奏型:{ _step:0.25, 轨:'X..x' } }, sections:{ 段:{...} }, form:['intro','A',...],
           loopFrom:'A'（循环起点；loop:false 为一次性短曲）, gain, reverb,
           fadeIn（秒，默认几乎为 0）, lowShelf（dB，约 160 Hz 以下）, air（dB，6 kHz 以上）, width（声像系数，默认 1.7）, tonic:'6,'（主音，默认音阶第一个音） }
   段    { 声部名:'谱', dr:'节奏型*3 加花', from:'A'（继承另一段的全部声部）, mute:['pad'],
           inst:{ 声部:'乐器' }（换乐器）, oct:{ 声部:1 }（移八度）, bpm, bpmTo（渐快 / 渐慢）, dyn:0.9,
           tr:2（整段移调，半音） }
   音符  [#|b] 级数 [八度] [时值] [装饰]
           级数   1 宫 2 商 3 角 4 清角 5 徵 6 羽 7 变宫；0 = 休止
           八度   ' 高八度（可叠用）  , 低八度
           时值   默认 1 拍；_ 减半（5_ 八分，5__ 十六分）；. 附点；t 三连音（×2/3）；:N 指定 N 拍
                  单独的 - 记号：前一音延长 1 拍（可跨小节线）
           装饰   ~ 揉弦 / 深颤音   * 轮指（拨弦）/ 颤音（弓弦吹管）  ^ 上倚音  v 下倚音
                  / 上滑音（由下滑入）  \ 下滑音（尾音下落）  > 重音  < 音内渐强
                  ) 连线（与下一音连奏，不重新起音）  @ 刮奏（拨弦：一个八度的上行琶音冲入本音；
                  弓弦吹管：由四度下大滑音）  & 下行刮奏
   和弦  用 + 连接：1,+5,+3:4（时值、装饰写在最后一个音上）。拨弦乐器上为扫弦。
   其他  | 小节线（解析时校验每小节拍数）  ; 换气（断开连奏乐句）
         !pp !p !mp !mf !f !ff 力度   !< !> 渐强 / 渐弱（到下一个力度记号为止）
   鼓谱  每个字符一格（默认十六分音符 _step:0.25 拍）：X 重击 x 普通 o 轻 r 滚奏 f 装饰音（flam）
         1–9 自定义力度  . 或 - 空；空格与 | 忽略。段内 dr:'a*3 b _*2'（_ = 空一小节）。
   ========================================================================== */
(function () {
  const SG = window.SG = window.SG || {};

  const LOOKAHEAD = 0.4;          // 前瞻排程时长（秒）：主线程偶尔卡顿时也不断音
  const INTERVAL = 25;            // 调度器周期（毫秒）
  const SLICE_MS = 8;             // 采样预渲染每片最长耗时
  const SAMPLE_BUDGET = 7e6;      // 采样缓存上限（浮点数个数，约 28MB）
  const DEG_SEMI = [0, 0, 2, 4, 5, 7, 9, 11];
  const NOTE_SEMI = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 };
  const PAN_WIDTH = 2.0;           // 谱面声像 × 此系数（上限 ±0.85）
  const DYN = { ppp: 0.25, pp: 0.34, p: 0.46, mp: 0.6, mf: 0.74, f: 0.88, ff: 1.0, fff: 1.08 };

  // ---------------------------------------------------------------- 工具 --
  function hash(s) {
    let h = 2166136261 >>> 0;
    for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619) >>> 0; }
    return h | 0;
  }
  // 装饰性随机（人性化、采样噪声）：自带种子，结果可复现，不影响游戏规则随机数
  function rng(seed) {
    let a = (seed | 0) ^ 0x5bd1e995;
    return function () {
      a |= 0; a = (a + 0x6D2B79F5) | 0;
      let t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }
  function mtof(m) { return 440 * Math.pow(2, (m - 69) / 12); }
  function keyToMidi(key, oct) {
    const m = /^([A-G])([#b]?)$/.exec(key || 'C');
    if (!m) return 60;
    let s = NOTE_SEMI[m[1]] + (m[2] === '#' ? 1 : m[2] === 'b' ? -1 : 0);
    return 12 * ((oct === undefined ? 4 : oct) + 1) + s;
  }
  function nowMs() { return (typeof performance !== 'undefined' && performance.now) ? performance.now() : Date.now(); }

  // ------------------------------------------------------------ 乐器注册 --
  // def.type：'sample'（预渲染采样，拨弦 / 打击）| 'legato'（单音连奏实时合成）| 'poly'（复音实时合成，垫音）
  const INST = {};
  function defineInst(name, def) { def.name = name; INST[name] = def; return def; }

  // ------------------------------------------------------------ 乐曲注册 --
  const PIECES = {};
  const COMPILED = {};
  function add(key, piece) { piece.key_ = key; PIECES[key] = piece; delete COMPILED[key]; return piece; }

  // 派生版本：移调 transpose（半音）/ 改速 bpm（冲锋乐句跟随当前战场曲的调性与速度）。
  // 派生曲目 key 形如 'clash|t3|b138'，不出现在 keys() 里。
  function variant(key, o) {
    const P = PIECES[key];
    if (!P) return null;
    o = o || {};
    const tr = Math.round(o.transpose || 0), bpm = o.bpm ? Math.round(o.bpm) : 0;
    if (!tr && (!bpm || bpm === P.bpm)) return key;
    const vk = key + '|t' + tr + '|b' + (bpm || P.bpm || 0);
    if (!PIECES[vk]) {
      const V = Object.assign({}, P, { transpose: (P.transpose || 0) + tr, _derived: true, _base: key });
      if (bpm) V.bpm = bpm;
      add(vk, V);
    }
    return vk;
  }

  // 地域 → 变奏 key 的回退表（未覆盖的文化回退到汉地；tarim / sarmatian 与邻近地域共用一首，
  // 如同 celt / german —— 塔里木绿洲诸国与贵霜同属犍陀罗—中亚乐风，萨尔马提亚为草原游牧）
  const CULTURE_FALLBACK = {
    han: 'han', nanman: 'han', yi: 'han', wa: 'wa', korea: 'korea', steppe: 'steppe', tarim: 'kushan',
    seasia: 'seasia', kushan: 'kushan', persia: 'persia', arab: 'arab', roman: 'roman', celt: 'celt',
    german: 'celt', sarmatian: 'steppe',
    // 第三版（不另作新曲）：天竺用贵霜的拉格曲（Yaman / Bhairav、西塔尔、班苏里、塔布拉），阿克苏姆 / 库施与毛里用阿拉伯曲
    india: 'kushan', africa: 'arab', moor: 'arab',
  };
  function resolve(kind, culture) {
    if (!kind) return null;
    if (kind.indexOf('@') >= 0) return PIECES[kind] ? kind : kind.split('@')[0];
    // 表中没有的文化先按 core.js 的 SG.cultureBase 回退
    const c = CULTURE_FALLBACK[culture] || (SG.cultureBase && CULTURE_FALLBACK[SG.cultureBase(culture)]) || culture;
    if (c && c !== 'han' && PIECES[kind + '@' + c]) return kind + '@' + c;
    return PIECES[kind] ? kind : null;
  }

  // ================================================================ 解析 ==
  const ORN_CHARS = '~*^v/\\><)@&';

  // 解析单个音（不含和弦）：返回 { acc, deg, oct, rest } 和剩余后缀
  function parseNoteHead(s) {
    const m = /^([#b]?)([0-7])([',]*)/.exec(s);
    if (!m) return null;
    let oct = 0;
    for (const c of m[3]) oct += c === "'" ? 1 : -1;
    return { acc: m[1], deg: +m[2], oct, rest: s.slice(m[0].length) };
  }

  // 解析后缀：时值修饰与装饰
  function parseSuffix(s, err) {
    let mul = 1, explicit = null;
    const orn = {};
    let i = 0;
    while (i < s.length) {
      const c = s[i];
      if (c === '_') { mul *= 0.5; i++; }
      else if (c === '.') { mul *= 1.5; i++; }
      else if (c === 't') { mul *= 2 / 3; i++; }
      else if (c === ':') {
        const m = /^:([0-9]*\.?[0-9]+)/.exec(s.slice(i));
        if (!m) { err('时值格式错误 ' + s); i++; continue; }
        explicit = parseFloat(m[1]); i += m[0].length;
      } else if (ORN_CHARS.indexOf(c) >= 0) {
        if (c === '~') orn.vib = (orn.vib || 0) + 1;
        else if (c === '*') orn.trem = true;
        else if (c === '^') orn.grace = 1;
        else if (c === 'v') orn.grace = -1;
        else if (c === '/') orn.slide = true;
        else if (c === '\\') orn.fall = true;
        else if (c === '>') orn.acc = true;
        else if (c === '<') orn.swell = true;
        else if (c === ')') orn.tie = true;
        else if (c === '@') orn.gliss = (orn.gliss || 0) + 1;
        else if (c === '&') orn.glissDown = true;
        i++;
      } else { err('未知记号 "' + c + '" 于 ' + s); i++; }
    }
    return { mul, explicit, orn };
  }

  // 一个声部字符串 → 事件列表（拍为单位）
  function parseVoice(str, meter, err) {
    const toks = String(str).trim().split(/\s+/).filter(Boolean);
    const evs = [];
    let beat = 0, barStart = 0, bar = 1, vel = DYN.mf, last = null;
    let hairpin = null;            // { from: 事件下标, v0 }
    const marks = [];              // 力度记号位置（用于渐强渐弱插值）
    for (const tk of toks) {
      if (tk === '|' || tk === '||' || tk === '|:' || tk === ':|') {
        const len = beat - barStart;
        if (Math.abs(len - meter) > 1e-6) err('第 ' + bar + ' 小节 ' + (+len.toFixed(3)) + ' 拍（应为 ' + meter + '）');
        barStart = beat; bar++;
        continue;
      }
      if (tk === '-') {
        if (last) { last.dur += 1; beat += 1; } else { beat += 1; }
        continue;
      }
      if (tk === ';') { if (last) last.breath = true; continue; }
      if (tk[0] === '!') {
        const d = tk.slice(1);
        if (d === '<' || d === '>') { hairpin = { from: evs.length, v0: vel, dir: d }; continue; }
        if (DYN[d] === undefined) { err('未知力度 ' + tk); continue; }
        if (hairpin) {
          // 线性插值 hairpin 区间内各音的力度
          const n = evs.length - hairpin.from;
          for (let k = 0; k < n; k++) evs[hairpin.from + k].vel = hairpin.v0 + (DYN[d] - hairpin.v0) * ((k + 0.5) / n);
          hairpin = null;
        }
        vel = DYN[d];
        marks.push(evs.length);
        continue;
      }
      // 音符 / 和弦 / 休止
      const parts = tk.split('+');
      const heads = [];
      let ok = true;
      for (let p = 0; p < parts.length; p++) {
        const h = parseNoteHead(parts[p]);
        if (!h) { err('无法解析 "' + tk + '"'); ok = false; break; }
        if (p < parts.length - 1 && h.rest) { err('和弦内只有最后一个音可带后缀：' + tk); }
        heads.push(h);
      }
      if (!ok) continue;
      const suf = parseSuffix(heads[heads.length - 1].rest, err);
      const dur = suf.explicit !== null ? suf.explicit * suf.mul : suf.mul;
      if (heads.length === 1 && heads[0].deg === 0) {
        last = { rest: true, beat, dur };
        evs.push(last);
        beat += dur;
        continue;
      }
      last = { beat, dur, notes: heads.map(h => ({ acc: h.acc, deg: h.deg, oct: h.oct })), vel, orn: suf.orn };
      if (suf.orn.acc) last.vel = Math.min(1.1, vel * 1.18);
      evs.push(last);
      beat += dur;
    }
    if (beat - barStart > 1e-6) {
      const len = beat - barStart;
      if (Math.abs(len - meter) > 1e-6) err('第 ' + bar + ' 小节 ' + (+len.toFixed(3)) + ' 拍（应为 ' + meter + '）');
    }
    return { all: evs, beats: beat };
  }

  // 鼓谱：一个节奏型 → { beats, hits: [{ lane, beat, vel, kind }] }
  function parsePattern(pat, err, name) {
    const step = pat._step || 0.25;
    const hits = [];
    let beats = -1;
    for (const lane in pat) {
      if (lane[0] === '_') continue;
      const s = String(pat[lane]).replace(/[\s|]/g, '');
      const len = s.length * step;
      if (beats >= 0 && Math.abs(len - beats) > 1e-6) err('节奏型 ' + name + ' 的轨 ' + lane + ' 长 ' + len + ' 拍，与其他轨不符');
      beats = Math.max(beats, len);
      for (let i = 0; i < s.length; i++) {
        const c = s[i];
        if (c === '.' || c === '-') continue;
        const b = i * step;
        if (c === 'X') hits.push({ lane, beat: b, vel: 1.0 });
        else if (c === 'x') hits.push({ lane, beat: b, vel: 0.74 });
        else if (c === 'o') hits.push({ lane, beat: b, vel: 0.44 });
        else if (c === 'f') { hits.push({ lane, beat: b - 0.06, vel: 0.42 }); hits.push({ lane, beat: b, vel: 0.84 }); }
        else if (c === 'r') { for (let k = 0; k < 4; k++) hits.push({ lane, beat: b + k * step / 4, vel: 0.42 + 0.14 * k }); }
        else if (c >= '1' && c <= '9') hits.push({ lane, beat: b, vel: (+c) / 9 });
        else err('节奏型 ' + name + ' 未知字符 ' + c);
      }
    }
    return { beats: Math.max(0, beats), hits, step };
  }

  // ================================================================ 编译 ==
  // 编译分两种驱动：compile() 同步跑完（测试 / 校验）；compileAsync() 每片 ≤ SLICE_MS，逐段编译不卡主线程
  function compile(key) {
    if (COMPILED[key]) return COMPILED[key];
    if (!PIECES[key]) return null;
    const g = compileGen(key);
    let r;
    do { r = g.next(); } while (!r.done);
    return r.value;
  }
  const compiling = new Map();
  function compileAsync(key) {
    if (COMPILED[key] || !PIECES[key]) return Promise.resolve(compile(key));
    if (compiling.has(key)) return compiling.get(key);
    const g = compileGen(key);
    const pr = new Promise(res => {
      const step = () => {
        const t0 = nowMs();
        let r;
        try {
          do { r = g.next(); } while (!r.done && nowMs() - t0 < SLICE_MS);
        } catch (e) { console.warn('乐曲编译失败', key, e); compiling.delete(key); res(null); return; }
        if (r.done) { compiling.delete(key); res(r.value); } else schedule(step);
      };
      schedule(step);
    });
    compiling.set(key, pr);
    return pr;
  }

  function* compileGen(key) {
    const P = PIECES[key];
    const errors = [];
    const meter = P.meter || 4;
    const keyMidi = keyToMidi(P.key || 'C', P.oct === undefined ? 4 : P.oct) + (P.transpose || 0);
    P._keyMidi = keyMidi;
    const cents = P.cents || {};
    // 调式音阶（相对“1”的半音 + 音分），供装饰音 / 刮奏取音
    const scale = String(P.scale || '1 2 3 5 6').trim().split(/\s+/).map(s => {
      const h = parseNoteHead(s);
      return h ? { semi: DEG_SEMI[h.deg] + (h.acc === '#' ? 1 : h.acc === 'b' ? -1 : 0), cents: cents[s] || 0 } : null;
    }).filter(Boolean).sort((a, b) => a.semi - b.semi);
    // 音阶内的全部音高（MIDI 浮点），覆盖 0..127
    const scalePitches = [];
    for (let o = -6; o <= 6; o++) for (const s of scale) scalePitches.push(keyMidi + o * 12 + s.semi + s.cents / 100);
    scalePitches.sort((a, b) => a - b);
    function neighbor(p, dir) {
      if (dir > 0) { for (const q of scalePitches) if (q > p + 0.3) return q; return p + 2; }
      for (let i = scalePitches.length - 1; i >= 0; i--) if (scalePitches[i] < p - 0.3) return scalePitches[i]; return p - 2;
    }
    function runBelow(p, span) { return scalePitches.filter(q => q < p - 0.3 && q >= p - span - 0.01); }
    function runAbove(p, span) { return scalePitches.filter(q => q > p + 0.3 && q <= p + span + 0.01).reverse(); }

    function pitchOf(n, voiceOct) {
      const accS = n.acc === '#' ? 1 : n.acc === 'b' ? -1 : 0;
      const name = (n.acc || '') + n.deg;
      const c = cents[name] || 0;
      return keyMidi + DEG_SEMI[n.deg] + accS + 12 * (n.oct + voiceOct) + c / 100;
    }

    // 持续音声部（呼麦等）的低音音高
    for (const v in P.voices) {
      const V = P.voices[v];
      if (V.drone) { const h = parseNoteHead(V.drone); if (h) V.droneMidi = pitchOf(h, 0); else errors.push('声部 ' + v + ' 的 drone 无法解析'); }
      if (!INST[V.inst]) errors.push('声部 ' + v + ' 未知乐器 ' + V.inst);
    }
    for (const l in (P.kit || {})) if (!INST[P.kit[l].inst]) errors.push('鼓轨 ' + l + ' 未知乐器 ' + P.kit[l].inst);

    // 节奏型
    const pats = {};
    for (const name in (P.pats || {})) pats[name] = parsePattern(P.pats[name], m => errors.push('[节奏型 ' + name + '] ' + m), name);

    // 段落（处理继承）
    const RESERVED = { from: 1, mute: 1, inst: 1, oct: 1, bpm: 1, bpmTo: 1, dyn: 1, dr: 1, bars: 1, label: 1, tr: 1 };
    function resolveSection(name, depth) {
      const S = P.sections[name];
      if (!S) { errors.push('未定义的段 ' + name); return null; }
      if (depth > 8) { errors.push('段继承过深 ' + name); return null; }
      let base = { voices: {}, inst: {}, oct: {}, dr: null, bpm: null, bpmTo: null, dyn: 1, tr: 0 };
      if (S.from) {
        const b = resolveSection(S.from, depth + 1);
        if (b) base = { voices: Object.assign({}, b.voices), inst: Object.assign({}, b.inst), oct: Object.assign({}, b.oct), dr: b.dr, bpm: b.bpm, bpmTo: null, dyn: b.dyn, tr: b.tr };
      }
      for (const k in S) {
        if (RESERVED[k]) continue;
        if (!P.voices[k]) { errors.push('[段 ' + name + '] 未知声部 ' + k); continue; }
        base.voices[k] = S[k];
      }
      if (S.mute) for (const v of S.mute) delete base.voices[v];
      if (S.inst) Object.assign(base.inst, S.inst);
      if (S.oct) Object.assign(base.oct, S.oct);
      if (S.dr !== undefined) base.dr = S.dr;
      if (S.bpm !== undefined) base.bpm = S.bpm;
      if (S.bpmTo !== undefined) base.bpmTo = S.bpmTo;
      if (S.dyn !== undefined) base.dyn = S.dyn;
      if (S.tr !== undefined) base.tr = S.tr;       // 段内移调（半音），如终曲高潮升高大二度
      return base;
    }

    const sections = {};
    const sampleKeys = new Set();
    for (const name in P.sections) {
      const R = resolveSection(name, 0);
      if (!R) continue;
      const TR = R.tr || 0;
      // 移调段的装饰音 / 刮奏仍取本调式音阶的音
      const nb = (p, d) => neighbor(p - TR, d) + TR;
      const rb = (p, s) => runBelow(p - TR, s).map(q => q + TR);
      const ra = (p, s) => runAbove(p - TR, s).map(q => q + TR);
      const items = [];
      let beats = 0;
      const lens = {};
      for (const v in R.voices) {
        const V = P.voices[v];
        const instName = R.inst[v] || V.inst;
        const def = INST[instName];
        if (!def) { errors.push('[段 ' + name + '] 声部 ' + v + ' 未知乐器 ' + instName); continue; }
        const voiceOct = (V.oct || 0) + (R.oct[v] || 0);
        const pv = parseVoice(R.voices[v], meter, m => errors.push('[段 ' + name + ' · ' + v + '] ' + m));
        lens[v] = pv.beats;
        beats = Math.max(beats, pv.beats);
        const evs = pv.all;
        const dyn = R.dyn;
        if (def.type === 'legato') {
          // 连续的音（无休止、无换气）组成一个乐句
          let ph = null;
          for (const e of evs) {
            if (e.rest) { ph = null; continue; }
            const n = e.notes[e.notes.length - 1];
            const p = pitchOf(n, voiceOct) + TR;
            const note = { beat: e.beat, dur: e.dur, p, vel: e.vel * dyn, orn: e.orn };
            if (e.orn.grace) note.gp = nb(p, e.orn.grace);
            if (e.orn.trem) note.tp = nb(p, 1);
            if (!ph) { ph = { type: 'p', voice: v, inst: instName, beat: e.beat, notes: [] }; items.push(ph); }
            ph.notes.push(note);
            if (e.breath) ph = null;
          }
        } else {
          for (const e of evs) {
            if (e.rest) continue;
            const ps = e.notes.map(n => pitchOf(n, voiceOct) + TR);
            const it = { type: def.type === 'sample' ? 's' : 'y', voice: v, inst: instName, beat: e.beat, dur: e.dur, ps, vel: e.vel * dyn, orn: e.orn };
            if (def.type === 'sample') {
              const top = ps[ps.length - 1];
              if (e.orn.grace) it.gp = nb(top, e.orn.grace);
              if (e.orn.gliss) it.run = rb(top, 12 * e.orn.gliss);
              if (e.orn.glissDown) it.run = ra(top, 12);
              if (e.orn.trem && def.trill) it.tp = nb(top, 1);
              for (const q of ps) sampleKeys.add(def.name + '|' + sampleKeyPitch(def, q));
              if (it.gp !== undefined) sampleKeys.add(def.name + '|' + sampleKeyPitch(def, it.gp));
              if (it.tp !== undefined) sampleKeys.add(def.name + '|' + sampleKeyPitch(def, it.tp));
              if (it.run) for (const q of it.run) sampleKeys.add(def.name + '|' + sampleKeyPitch(def, q));
            }
            items.push(it);
          }
        }
      }
      // 各声部长度必须一致
      for (const v in lens) if (Math.abs(lens[v] - beats) > 1e-6) errors.push('[段 ' + name + '] 声部 ' + v + ' 长 ' + lens[v] + ' 拍，段长 ' + beats + ' 拍');
      // 鼓谱
      if (R.dr) {
        const seq = [];
        for (const tk of String(R.dr).trim().split(/\s+/)) {
          const m = /^([^*]+)(?:\*(\d+))?$/.exec(tk);
          if (!m) { errors.push('[段 ' + name + '] 鼓谱序列错误 ' + tk); continue; }
          const n = m[2] ? +m[2] : 1;
          for (let k = 0; k < n; k++) seq.push(m[1]);
        }
        let b = 0;
        for (const pn of seq) {
          if (pn === '_') { b += meter; continue; }
          const pt = pats[pn];
          if (!pt) { errors.push('[段 ' + name + '] 未知节奏型 ' + pn); continue; }
          for (const h of pt.hits) {
            const K = P.kit[h.lane];
            if (!K) { errors.push('[节奏型 ' + pn + '] 未知鼓轨 ' + h.lane); continue; }
            const def = INST[K.inst];
            if (!def) { errors.push('鼓轨 ' + h.lane + ' 未知乐器 ' + K.inst); continue; }
            const pitch = K.note ? pitchOf(parseNoteHead(K.note), 0) + TR : null;
            items.push({ type: 'd', lane: h.lane, inst: K.inst, beat: b + h.beat, vel: h.vel * R.dyn, art: K.art || 0, p: pitch });
            const nv = def.variants || 1;
            for (let k = 0; k < nv; k++) sampleKeys.add(def.name + '|' + drumKey(def, K.art || 0, pitch, k));
          }
          b += pt.beats;
        }
        if (beats === 0) beats = b;
        else if (b > beats + 1e-6) errors.push('[段 ' + name + '] 鼓谱 ' + b + ' 拍，超过段长 ' + beats + ' 拍');
        else if (b < beats - 1e-6 && seq.length) {
          // 鼓谱不足段长时循环补齐
          const loopLen = b;
          if (loopLen > 0) {
            const base = items.filter(x => x.type === 'd');
            for (let off = loopLen; off < beats - 1e-6; off += loopLen) {
              for (const h of base) if (h.beat + off < beats - 1e-6) items.push(Object.assign({}, h, { beat: h.beat + off }));
            }
          }
        }
      }
      if (Math.abs(beats / meter - Math.round(beats / meter)) > 1e-6) errors.push('[段 ' + name + '] 段长 ' + beats + ' 拍，不是整小节');
      items.sort((a, b) => a.beat - b.beat);
      const bpm0 = R.bpm || P.bpm || 90;
      const bpm1 = R.bpmTo || bpm0;
      const tf = makeTime(beats, bpm0, bpm1);
      sections[name] = { name, beats, items, time: tf.time, dur: tf.dur, bars: beats / meter, bpm: bpm0, bpmTo: bpm1 };
      yield;
    }
    const form = (P.form || Object.keys(P.sections)).filter(n => { if (!sections[n]) { errors.push('曲式中未知的段 ' + n); return false; } return true; });
    let loopFrom = 0;
    if (P.loopFrom !== undefined) {
      loopFrom = typeof P.loopFrom === 'number' ? P.loopFrom : form.indexOf(P.loopFrom);
      if (loopFrom < 0) { errors.push('loopFrom 不在曲式中'); loopFrom = 0; }
    }
    // 主音（音级 0..11）：piece.tonic（如 '6,'）或调式音阶的第一个音
    const th = parseNoteHead(String(P.tonic || String(P.scale || '1').trim().split(/\s+/)[0]));
    const tonicPc = th ? (((Math.round(keyMidi + DEG_SEMI[th.deg] + (th.acc === '#' ? 1 : th.acc === 'b' ? -1 : 0)) % 12) + 12) % 12) : ((Math.round(keyMidi) % 12 + 12) % 12);
    let introDur = 0, loopDur = 0;
    form.forEach((n, i) => { if (i < loopFrom) introDur += sections[n].dur; else loopDur += sections[n].dur; });
    const C = { key, piece: P, sections, form, loopFrom, loop: P.loop !== false, errors, sampleKeys: Array.from(sampleKeys), introDur, loopDur, meter, tonicPc };
    COMPILED[key] = C;
    return C;
  }

  function makeTime(beats, b0, b1) {
    if (!b1 || Math.abs(b1 - b0) < 1e-6 || beats <= 0) { const k = 60 / b0; return { time: b => b * k, dur: beats * k }; }
    const r = (b1 - b0) / beats;
    const time = b => 60 / r * Math.log((b0 + r * b) / b0);
    return { time, dur: time(beats) };
  }

  // 采样键：音高量化到 1 音分（同一音高共用采样）
  function sampleKeyPitch(def, p) {
    if (def.pitchless) return 'x';
    return (Math.round(p * 100) / 100).toFixed(2);
  }
  function drumKey(def, art, pitch, variant) {
    return 'a' + art + (pitch !== null && pitch !== undefined && !def.pitchless ? '@' + (Math.round(pitch * 100) / 100).toFixed(2) : '') + '#' + variant;
  }

  // ============================================================ 采样缓存 ==
  const SAMPLES = new Map();     // 'inst|key' → { data: Float32Array, sr, buf: AudioBuffer|null, used }
  let sampleTotal = 0;
  const jobs = [];
  let pumping = false;
  const pending = new Map();     // fullKey → Promise

  function parseFullKey(fk) {
    const i = fk.indexOf('|');
    return { inst: fk.slice(0, i), sub: fk.slice(i + 1) };
  }

  // 创建渲染任务（生成器）
  function makeJob(fk) {
    const { inst, sub } = parseFullKey(fk);
    const def = INST[inst];
    if (!def || !def.render) return null;
    const sr = def.sr || 32000;
    let gen;
    if (sub[0] === 'a') {
      // 打击：a<art>[@pitch]#variant
      const m = /^a([^@#]+)(?:@([0-9.\-]+))?#(\d+)$/.exec(sub);
      const art = isNaN(+m[1]) ? m[1] : +m[1];
      const pitch = m[2] !== undefined ? parseFloat(m[2]) : null;
      gen = def.render({ sr, art, pitch, freq: pitch !== null ? mtof(pitch) : 0, variant: +m[3], seed: hash(fk) });
    } else {
      const p = sub === 'x' ? 60 : parseFloat(sub);
      gen = def.render({ sr, pitch: p, freq: mtof(p), seed: hash(fk) });
    }
    return { fk, gen, sr };
  }

  function requestSample(fk) {
    if (SAMPLES.has(fk)) return Promise.resolve();
    if (pending.has(fk)) return pending.get(fk);
    const job = makeJob(fk);
    if (!job) return Promise.resolve();
    const pr = new Promise(res => { job.resolve = res; });
    pending.set(fk, pr);
    jobs.push(job);
    pump();
    return pr;
  }

  // 下一个宏任务执行 f（MessageChannel 比 setTimeout(0) 少 4ms 钳制）
  let scheduleImpl = null;
  function schedule(f) {
    if (!scheduleImpl) {
      if (typeof MessageChannel !== 'undefined') {
        const ch = new MessageChannel();
        const q = [];
        ch.port1.onmessage = () => { const fn = q.shift(); if (fn) fn(); };
        if (ch.port1.unref) ch.port1.unref();   // Node 下不阻止进程退出
        scheduleImpl = fn => { q.push(fn); ch.port2.postMessage(0); };
      } else scheduleImpl = fn => setTimeout(fn, 0);
    }
    scheduleImpl(f);
  }

  // 渲染完成即转成 AudioBuffer（无需 AudioContext；在分片任务里完成，避免播放时在调度器里集中转换）
  function toAudioBuffer(data, sr) {
    try {
      if (typeof AudioBuffer !== 'function') return null;
      const b = new AudioBuffer({ length: data.length, numberOfChannels: 1, sampleRate: sr });
      if (b.copyToChannel) b.copyToChannel(data, 0); else b.getChannelData(0).set(data);
      return b;
    } catch (e) { return null; }
  }
  function storeSample(fk, data, sr) {
    const buf = toAudioBuffer(data, sr);
    SAMPLES.set(fk, { data: buf ? null : data, len: data.length, sr, buf, used: nowMs() });
    sampleTotal += data.length;
  }
  function finishJob(job, data) {
    if (data) storeSample(job.fk, data, job.sr);
    pending.delete(job.fk);
    job.resolve();
  }

  function pump() {
    if (pumping) return;
    pumping = true;
    const step = () => {
      const t0 = nowMs();
      try {
        while (jobs.length && nowMs() - t0 < SLICE_MS) {
          const j = jobs[0];
          let r;
          try { r = j.gen.next(); } catch (e) { console.warn('乐器采样渲染失败', j.fk, e); jobs.shift(); finishJob(j, null); continue; }
          if (r.done) { jobs.shift(); finishJob(j, r.value); }
        }
      } catch (e) { console.warn(e); }
      if (jobs.length) schedule(step);
      else { pumping = false; evict(); }
    };
    schedule(step);
  }

  // 同步渲染（离线测试 / 兜底）
  function renderSampleSync(fk) {
    if (SAMPLES.has(fk)) return;
    const job = makeJob(fk);
    if (!job) return;
    let r;
    do { r = job.gen.next(); } while (!r.done);
    storeSample(fk, r.value, job.sr);
  }

  // 不可淘汰的采样：每个实时引擎一份（正在播放 / 准备中的曲目所需），外加预热（prewarm）的一份。
  // 淘汰时取所有集合的并集——离线渲染或第二个引擎不会解除实时音乐的保护。
  const pinSets = new Set();
  const warmPins = new Set();
  function isPinned(k) {
    if (warmPins.has(k)) return true;
    for (const s of pinSets) if (s.has(k)) return true;
    return false;
  }
  function evict() {
    if (sampleTotal <= SAMPLE_BUDGET) return;
    const arr = Array.from(SAMPLES.entries()).filter(e => !isPinned(e[0])).sort((a, b) => a[1].used - b[1].used);
    for (const [k, s] of arr) {
      if (sampleTotal <= SAMPLE_BUDGET * 0.8) break;
      SAMPLES.delete(k); sampleTotal -= s.len;
    }
  }

  function getBuffer(fk, ctx) {
    const s = SAMPLES.get(fk);
    if (!s) return null;
    s.used = nowMs();
    if (!s.buf) {
      // 兜底：不支持 AudioBuffer 构造函数的旧浏览器
      try {
        s.buf = ctx.createBuffer(1, s.len, s.sr);
        if (s.buf.copyToChannel) s.buf.copyToChannel(s.data, 0); else s.buf.getChannelData(0).set(s.data);
        s.data = null;
      } catch (e) { return null; }
    }
    return s.buf;
  }

  // pins：保护这些采样的集合（引擎传自己的；不传 = 预热，只保护最近一次预热的曲目）
  function prepare(key, pins) {
    return compileAsync(key).then(C => {
      if (!C) return;
      if (!pins) { warmPins.clear(); pins = warmPins; }
      for (const k of C.sampleKeys) pins.add(k);
      return Promise.all(C.sampleKeys.map(requestSample)).then(() => undefined);
    });
  }
  function prepareSync(key) {
    const C = compile(key);
    if (!C) return;
    for (const k of C.sampleKeys) renderSampleSync(k);
  }

  // ============================================================ 共享资源 ==
  // 每个 AudioContext 一份：噪声缓冲、混响脉冲、PeriodicWave 缓存
  function ctxRes(ctx) {
    if (ctx._sgMusic) return ctx._sgMusic;
    const sr = ctx.sampleRate;
    const R = { waves: {}, noise: null };
    const n = Math.round(sr * 2);
    const nb = ctx.createBuffer(1, n, sr);
    const d = nb.getChannelData(0);
    const r = rng(12345);
    for (let i = 0; i < n; i++) d[i] = r() * 2 - 1;
    R.noise = nb;
    ctx._sgMusic = R;
    return R;
  }

  // 程序生成的混响脉冲：早期反射 + 指数衰减的去相关噪声，高频衰减更快
  // 生成器：每 16384 个采样让出一次（实时模式分片生成，见 impulseAsync）
  const IR_SEC = 3.2, IR_DECAY = 2.5;
  function* impulseGen(ctx, seconds, decay) {
    const sr = ctx.sampleRate;
    const n = Math.round(sr * seconds);
    const buf = ctx.createBuffer(2, n, sr);
    for (let c = 0; c < 2; c++) {
      const d = buf.getChannelData(c);
      const r = rng(777 + c * 31);
      const pre = Math.round(sr * 0.012);
      let lp = 0;
      for (let i = pre; i < n; i++) {
        const t = (i - pre) / sr;
        const e = Math.exp(-t * 6.9 / decay);
        // 随时间变暗的一阶低通
        const k = 0.75 - 0.6 * Math.min(1, t / decay);
        lp += (r() * 2 - 1 - lp) * k;
        d[i] = lp * e * (t < 0.06 ? t / 0.06 * 0.6 + 0.4 : 1);
        if ((i & 16383) === 16383) yield;
      }
      // 早期反射
      const taps = [0.017, 0.023, 0.031, 0.041, 0.053, 0.067, 0.079];
      taps.forEach((tt, k) => {
        const i = Math.round(sr * (tt + c * 0.0031 * (k % 3)));
        if (i < n) d[i] += (k % 2 ? -1 : 1) * 0.5 * Math.exp(-k * 0.35);
      });
      // 归一化能量
      let e2 = 0;
      for (let i = 0; i < n; i++) e2 += d[i] * d[i];
      const g = 1 / Math.sqrt(e2);           // 单位能量：湿声功率 ≈ 干声功率 × 发送量²
      for (let i = 0; i < n; i++) d[i] *= g;
      yield;
    }
    return buf;
  }
  function makeImpulse(ctx, seconds, decay) {
    const g = impulseGen(ctx, seconds, decay);
    let r;
    do { r = g.next(); } while (!r.done);
    return r.value;
  }
  function impulseAsync(ctx, seconds, decay) {
    const g = impulseGen(ctx, seconds, decay);
    return new Promise(res => {
      const step = () => {
        const t0 = nowMs();
        let r;
        try { do { r = g.next(); } while (!r.done && nowMs() - t0 < SLICE_MS); }
        catch (e) { console.warn('混响生成失败', e); res(null); return; }
        if (r.done) res(r.value); else schedule(step);
      };
      schedule(step);
    });
  }

  // 软限幅曲线：|x| ≤ 0.75 线性，其上平滑逼近 0.98（输入域 ±2）
  function softClipCurve() {
    const N = 4097, c = new Float32Array(N);
    for (let i = 0; i < N; i++) {
      const x = (i / (N - 1)) * 4 - 2;
      const a = Math.abs(x);
      const y = a <= 0.75 ? a : 0.75 + 0.23 * Math.tanh((a - 0.75) / 0.23);
      c[i] = Math.sign(x) * y * 0.5;  // 前级 ×0.5 → 后级 ×2 还原
    }
    return c;
  }

  // ============================================================== 引擎 ==
  class Engine {
    constructor(ctx, dest, opts) {
      opts = opts || {};
      this.ctx = ctx;
      this.offline = !!opts.offline;
      this.res = ctxRes(ctx);
      this.tracks = [];
      this.onEnded = null;
      this.volume = opts.volume === undefined ? 1 : opts.volume;
      this.stems = opts.stems || null;           // 测试：只保留这些声部
      const c = ctx;
      // 总线：各曲 → mix → 黏合压缩 → 限幅 → 软削波 → 音量 → dest
      this.mix = c.createGain();
      this.revIn = c.createGain();
      const hp = c.createBiquadFilter(); hp.type = 'highpass'; hp.frequency.value = 180; hp.Q.value = 0.6;
      const lp = c.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 10000; lp.Q.value = 0.5;
      this.conv = c.createConvolver();
      try { this.conv.normalize = false; } catch (e) { /* 忽略 */ }
      // 脉冲响应每个 AudioContext 只生成一次；实时模式分片生成后在单独的任务里装入卷积器
      // （装入前的约 0.2 秒内混响无声，只影响第一首曲子的开头）
      const R = this.res;
      if (R.ir) this.conv.buffer = R.ir;
      else if (this.offline) { R.ir = makeImpulse(c, IR_SEC, IR_DECAY); this.conv.buffer = R.ir; }
      else {
        if (!R.irPromise) R.irPromise = impulseAsync(c, IR_SEC, IR_DECAY).then(b => { R.ir = b; return b; });
        R.irPromise.then(b => { if (b && !this.disposed) schedule(() => { try { if (!this.disposed) this.conv.buffer = b; } catch (e) { /* 忽略 */ } }); });
      }
      this.revOut = c.createGain(); this.revOut.gain.value = 0.8;
      this.revIn.connect(hp); hp.connect(lp); lp.connect(this.conv); this.conv.connect(this.revOut); this.revOut.connect(this.mix);
      this.glue = c.createDynamicsCompressor();
      setP(this.glue.threshold, -20); setP(this.glue.knee, 10); setP(this.glue.ratio, 2.2);
      setP(this.glue.attack, 0.025); setP(this.glue.release, 0.3);
      this.lim = c.createDynamicsCompressor();
      setP(this.lim.threshold, -4); setP(this.lim.knee, 0); setP(this.lim.ratio, 20);
      setP(this.lim.attack, 0.002); setP(this.lim.release, 0.12);
      this.trim = c.createGain(); this.trim.gain.value = 0.62;  // 抵消压缩器的自动补偿增益
      this.pre = c.createGain(); this.pre.gain.value = 0.5;
      this.shaper = c.createWaveShaper(); this.shaper.curve = softClipCurve();
      try { this.shaper.oversample = '2x'; } catch (e) { /* 忽略 */ }
      this.post = c.createGain(); this.post.gain.value = 2;
      this.out = c.createGain(); this.out.gain.value = this.volume;
      // 35 Hz 高通：手机 / 笔记本扬声器放不出的次低频不再推动压缩器与限幅器
      this.hpf = c.createBiquadFilter(); this.hpf.type = 'highpass'; this.hpf.frequency.value = 35; this.hpf.Q.value = 0.7;
      this.mix.connect(this.hpf); this.hpf.connect(this.glue); this.glue.connect(this.lim); this.lim.connect(this.trim);
      this.trim.connect(this.pre); this.pre.connect(this.shaper); this.shaper.connect(this.post); this.post.connect(this.out);
      this.out.connect(dest);
      this.timer = null;
      this.duckGain = 1;
      this._token = 0;              // 主曲目请求序号（新的主曲目请求作废尚在准备的旧请求）
      this._ovToken = 0;            // 叠加短曲请求序号（与主曲目互不作废）
      this._pending = new Map();    // 准备中的曲目 key → 计数（其采样同样受保护）
      this.pins = new Set();
      if (!this.offline) pinSets.add(this.pins);
    }

    _repin() {
      const pins = this.pins;
      pins.clear();
      const keys = this.tracks.filter(x => !x.stopping).map(x => x.key).concat(Array.from(this._pending.keys()));
      for (const key of keys) { const C = COMPILED[key]; if (C) for (const k of C.sampleKeys) pins.add(k); }
    }

    // 当前主曲目（非叠加）的信息：{ key, bpm, meter, tonicPc }
    mainInfo() {
      const tr = this.tracks.find(x => !x.stopping && !x.overlay);
      if (!tr) return null;
      const sec = tr.seg ? tr.seg.sec : tr.C.sections[tr.C.form[tr.C.loopFrom]];
      return { key: tr.key, bpm: sec.bpm, meter: tr.C.meter, tonicPc: tr.C.tonicPc };
    }

    // 主曲目在 after 秒之后的下一个拍点（grid 拍一格；12/8 等复拍子用 3）；没有主曲目时返回 after
    nextBeat(after, grid) {
      const tr = this.tracks.find(x => !x.stopping && !x.overlay && x.seg);
      if (!tr) return after;
      grid = grid || 1;
      const seg = tr.seg, sec = seg.sec;
      if (seg.t0 <= after) {
        for (let b = 0; b <= sec.beats + 1e-6; b += grid) { const t = seg.t0 + sec.time(b); if (t >= after - 1e-4) return t; }
        return seg.t0 + sec.dur;
      }
      // 排程已进入下一段：按该段起点的拍长往回推
      const bd = sec.time(grid);
      if (!(bd > 0)) return after;
      return seg.t0 - Math.floor((seg.t0 - after) / bd) * bd;
    }

    setVolume(v) {
      this.volume = v;
      try { const t = this.ctx.currentTime; this.out.gain.cancelScheduledValues(t); this.out.gain.setTargetAtTime(v, t, 0.05); } catch (e) { /* 忽略 */ }
    }

    get current() {
      const t = this.tracks.find(x => !x.stopping);
      return t ? t.key : null;
    }

    // 播放曲目（交叉淡入淡出）。返回 Promise（采样就绪、开始播放时 resolve）
    play(key, opts) {
      opts = opts || {};
      if (!PIECES[key]) return Promise.resolve(false);
      const fadeOut = opts.fade === undefined ? 0.8 : opts.fade;
      const ov = !!opts.overlay;
      const token = ov ? ++this._ovToken : ++this._token;
      const pend = this._pending;
      pend.set(key, (pend.get(key) || 0) + 1);
      const done = () => { const n = (pend.get(key) || 1) - 1; if (n > 0) pend.set(key, n); else pend.delete(key); };
      const go = () => {
        done();
        if (token !== (ov ? this._ovToken : this._token) || this.disposed) { this._repin(); return false; }
        const C = compile(key);
        if (!C) return false;
        const now = this.ctx.currentTime;
        if (opts.overlay) {
          // 叠加短曲（冲锋乐句）：压低主曲，停掉别的叠加曲
          for (const t of this.tracks) if (!t.stopping && t.overlay) t.stop(now, 0.2);
          this._duckLevel = opts.duck === undefined ? 0.22 : opts.duck;
          this.duck(this._duckLevel, 0.25);
        } else {
          // 只淡出旧的主曲目；正在响的冲锋乐句继续奏完（新主曲目同样被压低，乐句结束后一起恢复）
          for (const t of this.tracks) if (!t.stopping && !t.overlay) t.stop(now, fadeOut);
        }
        let t0 = opts.at !== undefined ? opts.at : now + 0.06;
        // 叠加短曲对齐主曲目的下一个拍点（最多推迟 0.7 秒）
        if (opts.sync && opts.at === undefined) { const tb = this.nextBeat(now + 0.05, opts.grid || 1); if (tb >= now + 0.03 && tb <= now + 0.75) t0 = tb; }
        // 新曲目默认直接以全音量进入（只把旧曲目淡出）：开头的锣、鼓、号角重音不被淡入吃掉。
        // 需要慢慢浮现的曲目在乐曲里写 fadeIn（秒）。
        const fadeIn = opts.fadeIn !== undefined ? opts.fadeIn : (C.piece.fadeIn !== undefined ? C.piece.fadeIn : 0.02);
        const tr = new Track(this, C, t0, fadeIn, ov);
        if (!ov && this.tracks.some(t => t.overlay && !t.stopping && !t.unducked)) tr.setDuck(this._duckLevel || 0.3, now, 0.05);
        this.tracks.push(tr);
        this._repin();
        this._ensureTimer();
        this.tick();
        return true;
      };
      if (this.offline) { prepareSync(key); return Promise.resolve(go()); }
      return prepare(key, this.pins).then(go, e => { done(); console.warn(e); return false; });
    }

    stop(fade) {
      this._token++; this._ovToken++;
      const now = this.ctx.currentTime;
      for (const t of this.tracks) if (!t.stopping) t.stop(now, fade === undefined ? 0.8 : fade);
    }

    // 压低（或恢复）当前非叠加曲目的音量：冲锋乐句叠加时使用
    duck(level, sec) {
      const now = this.ctx.currentTime;
      for (const t of this.tracks) if (!t.stopping && !t.overlay) t.setDuck(level, now, sec === undefined ? 0.3 : sec);
    }

    _ensureTimer() {
      if (this.offline || this.timer) return;
      this.timer = setInterval(() => this.tick(), INTERVAL);
    }

    tick() {
      try {
        const now = this.ctx.currentTime;
        const horizon = now + LOOKAHEAD;
        for (const t of this.tracks) t.scheduleUntil(horizon, now);
        // 叠加短曲的音符奏完即恢复主曲音量（锣、混响的余音继续自然衰减）
        for (const t of this.tracks) {
          if (t.overlay && !t.stopping && !t.unducked && t.seg === null && now >= t.endTime - 0.3) { t.unducked = true; this.duck(1, 1.0); }
        }
        // 清理已结束的曲目
        for (let i = this.tracks.length - 1; i >= 0; i--) {
          const t = this.tracks[i];
          if (t.dead(now)) {
            t.dispose();
            this.tracks.splice(i, 1);
            this._dirtyPins = true;
            if (t.finished && !t.stopping) {
              if (t.overlay && !t.unducked) this.duck(1, 0.6);
              if (this.onEnded) { try { this.onEnded(t.key, t.overlay); } catch (e) { console.warn(e); } }
            }
          }
        }
        if (this._dirtyPins) { this._dirtyPins = false; this._repin(); }
        if (!this.tracks.length && this.timer) { clearInterval(this.timer); this.timer = null; }
      } catch (e) { console.warn(e); }
    }

    scheduleUntil(t) { for (const tr of this.tracks) tr.scheduleUntil(t, 0); }

    dispose() {
      this.disposed = true;
      pinSets.delete(this.pins);
      if (this.timer) { clearInterval(this.timer); this.timer = null; }
      for (const t of this.tracks) t.dispose();
      this.tracks = [];
      try { this.out.disconnect(); } catch (e) { /* 忽略 */ }
    }
  }

  function setP(p, v) { try { p.value = v; } catch (e) { /* 忽略 */ } }

  // ----------------------------------------------------------- 曲目实例 --
  class Track {
    constructor(eng, C, t0, fadeIn, overlay) {
      this.eng = eng; this.C = C; this.key = C.key; this.overlay = overlay;
      const ctx = this.ctx = eng.ctx;
      const P = C.piece;
      this.rnd = rng(hash(C.key) + 99);
      this.gainTarget = P.gain === undefined ? 1 : P.gain;
      this.bus = ctx.createGain();
      this.send = ctx.createGain();
      this.duckNode = ctx.createGain();
      // 曲目均衡：lowShelf（dB，约 160 Hz 以下；战场曲的大鼓 / 低音弦乐过重时收一点）、
      // air（dB，6 kHz 以上；竖琴 / 古琴 / 甘美兰等高频很少的地图曲提一点亮度）
      let node = this.bus;
      this.eq = [];
      if (P.lowShelf) {
        const f = ctx.createBiquadFilter(); f.type = 'lowshelf'; f.frequency.value = 160; f.gain.value = P.lowShelf;
        node.connect(f); node = f; this.eq.push(f);
      }
      if (P.air) {
        const f = ctx.createBiquadFilter(); f.type = 'highshelf'; f.frequency.value = 6000; f.gain.value = P.air;
        node.connect(f); node = f; this.eq.push(f);
      }
      node.connect(this.duckNode);
      this.send.connect(eng.revIn);
      this.duckNode.connect(eng.mix);
      const g0 = this.gainTarget, s0 = g0 * (P.reverb === undefined ? 1 : P.reverb);
      if (fadeIn > 0.01) {
        this.bus.gain.setValueAtTime(0, t0); this.bus.gain.linearRampToValueAtTime(g0, t0 + fadeIn);
        this.send.gain.setValueAtTime(0, t0); this.send.gain.linearRampToValueAtTime(s0, t0 + fadeIn);
      } else { this.bus.gain.setValueAtTime(g0, t0); this.send.gain.setValueAtTime(s0, t0); }
      this.channels = {};
      this.nodes = new Set();
      this.segIndex = 0;
      this.seg = null;
      this.t0 = t0;
      this.stopping = false;
      this.finished = false;
      this.endTime = Infinity;
      this.stopAt = Infinity;
      this.loopCount = 0;
      this._startSeg(0, t0);
    }

    channel(name, isDrum) {
      let ch = this.channels[name];
      if (ch) return ch;
      const P = this.C.piece, ctx = this.ctx;
      const V = isDrum ? P.kit[name] : P.voices[name];
      const def = INST[V.inst] || {};
      const input = ctx.createGain();
      let gain = (V.gain === undefined ? 1 : V.gain) * (def.gain === undefined ? 1 : def.gain);
      if (this.eng.stems && this.eng.stems.indexOf(name) < 0) gain = 0;
      input.gain.value = gain;
      let node = input;
      let pan = null;
      // 声像按乐曲 width（默认 PAN_WIDTH）放宽：谱面写的是相对位置，拨弦与打击乐因此分得更开
      const pv = (V.pan !== undefined ? V.pan : (def.pan || 0)) * (P.width !== undefined ? P.width : PAN_WIDTH);
      if (ctx.createStereoPanner && pv) { pan = ctx.createStereoPanner(); pan.pan.value = Math.max(-0.85, Math.min(0.85, pv)); input.connect(pan); node = pan; }
      node.connect(this.bus);
      const sg = ctx.createGain();
      sg.gain.value = V.rev !== undefined ? V.rev : (def.rev === undefined ? 0.25 : def.rev);
      node.connect(sg); sg.connect(this.send);
      ch = this.channels[name] = { input, pan, sg, def, V, name };
      return ch;
    }

    _startSeg(i, t) {
      const C = this.C;
      if (i >= C.form.length) {
        if (!C.loop) { this.seg = null; this.endTime = t; return; }
        i = C.loopFrom; this.loopCount++;
      }
      this.segIndex = i;
      this.seg = { sec: C.sections[C.form[i]], t0: t, i: 0 };
    }

    // 排程直到 horizon 秒
    scheduleUntil(horizon, now) {
      if (this.stopping) return;
      let guard = 0;
      while (this.seg && guard++ < 64) {
        const seg = this.seg, sec = seg.sec, items = sec.items;
        while (seg.i < items.length) {
          const it = items[seg.i];
          const t = seg.t0 + sec.time(it.beat);
          if (t > horizon) return;
          seg.i++;
          // 主线程卡顿导致落后：短音直接跳过，避免一次涌出一堆音
          if (!this.eng.offline && t < now - 0.08 && it.type !== 'p' && it.type !== 'y') continue;
          try { this.fire(it, seg, t); } catch (e) { console.warn('音乐排程出错', e); }
        }
        const tEnd = seg.t0 + sec.dur;
        if (tEnd > horizon) return;
        this._startSeg(this.segIndex + 1, tEnd);
      }
    }

    // 拍 → 绝对时间（考虑段内渐快渐慢）
    tAt(seg, beat) { return seg.t0 + seg.sec.time(beat); }

    fire(it, seg, t) {
      const def = INST[it.inst];
      if (!def) return;
      const P = this.C.piece;
      const ch = this.channel(it.type === 'd' ? it.lane : it.voice, it.type === 'd');
      if (ch.input.gain.value === 0) return;
      const r = this.rnd;
      // 人性化：时值微偏差与力度起伏；强拍略重（可由乐曲 accents 指定每拍的轻重）
      const meter = this.C.meter;
      const human = beat => {
        const inBar = beat - Math.floor(beat / meter + 1e-9) * meter;
        const ib = Math.round(inBar);
        let m;
        if (Math.abs(inBar - ib) > 1e-6) m = 0.95;
        else if (P.accents) m = P.accents[ib % P.accents.length] || 1;
        else m = ib === 0 ? 1.06 : 1.0;
        return m * (1 + (r() + r() - 1) * 0.06);
      };
      const jit = (r() + r() - 1) * (def.humanT === undefined ? 0.007 : def.humanT);
      const floorT = this.eng.offline ? 0 : this.ctx.currentTime;
      const tt = Math.max(floorT, t + jit);
      if (it.type === 'd') {
        const nv = def.variants || 1;
        const variant = Math.floor(r() * nv);
        const fk = def.name + '|' + drumKey(def, it.art, it.p, variant);
        const K = P.kit[it.lane];
        this.playBuffer(ch, fk, tt, Math.max(0.05, it.vel * human(it.beat)), { rate: 1, dur: K.choke || null, release: 0.08, def });
        return;
      }
      if (it.type === 's') { playPluck(this, ch, def, it, seg, tt, Math.max(0.05, it.vel * human(it.beat))); return; }
      if (it.type === 'y') {
        const t1 = this.tAt(seg, it.beat + it.dur);
        def.play(this, ch, it, tt, t1 - t, Math.max(0.05, it.vel * human(it.beat)), r);
        return;
      }
      if (it.type === 'p') {
        const notes = it.notes.map((n, k) => {
          const nt = Math.max(floorT, this.tAt(seg, n.beat) + (k === 0 ? jit : (r() + r() - 1) * 0.004));
          return { t: nt, d: this.tAt(seg, n.beat + n.dur) - this.tAt(seg, n.beat), p: n.p, f: mtof(n.p), v: Math.max(0.05, n.vel * human(n.beat)), orn: n.orn, gp: n.gp, tp: n.tp };
        });
        // 落后时截去已过去的部分
        for (let k = 1; k < notes.length; k++) if (notes[k].t < notes[k - 1].t + 0.01) notes[k].t = notes[k - 1].t + 0.01;
        def.phrase(this, ch, notes, r);
      }
    }

    // 播放一个预渲染采样
    playBuffer(ch, fk, t, vel, o) {
      const ctx = this.ctx;
      // 轮指的随机微偏差、倚音提前量可能让起点落在 0 之前（AudioParam 不接受负时间）
      t = Math.max(t, this.eng.offline ? 0 : ctx.currentTime);
      let buf = getBuffer(fk, ctx);
      if (!buf) {
        if (this.eng.offline) { renderSampleSync(fk); buf = getBuffer(fk, ctx); }
        else { requestSample(fk); return null; }
        if (!buf) return null;
      }
      const src = ctx.createBufferSource();
      src.buffer = buf;
      const rate = o.rate || 1;
      src.playbackRate.setValueAtTime(rate, t);
      const g = ctx.createGain();
      const curve = o.def && o.def.velCurve !== undefined ? o.def.velCurve : 1.5;
      const amp = Math.pow(Math.min(1.2, vel), curve);
      g.gain.setValueAtTime(amp, t);
      let out = g;
      if (o.lp) {
        const f = ctx.createBiquadFilter(); f.type = 'lowpass'; f.frequency.setValueAtTime(o.lp, t); f.Q.value = 0.4;
        g.connect(f); out = f;
      }
      src.connect(g); out.connect(ch.input);
      const natural = buf.duration / rate;
      let end = t + natural;
      if (o.dur && o.dur < natural) {
        const rel = o.release || 0.1;
        g.gain.setValueAtTime(amp, t + o.dur);
        g.gain.setTargetAtTime(0, t + o.dur, rel / 3);
        end = t + o.dur + rel + 0.02;
      }
      if (o.bend) o.bend(src.playbackRate, t, rate);
      src.start(t);
      try { src.stop(end); } catch (e) { /* 忽略 */ }
      this.track(src, [g, out]);
      return { src, g, amp, end };
    }

    // 登记节点：曲目停止时统一停止，结束后断开
    track(src, extra) {
      const nodes = this.nodes;
      const rec = { src, extra };
      nodes.add(rec);
      src.onended = () => {
        nodes.delete(rec);
        try { src.disconnect(); } catch (e) { /* 忽略 */ }
        if (extra) for (const n of extra) { try { n.disconnect(); } catch (e) { /* 忽略 */ } }
      };
    }

    setDuck(level, now, sec) {
      const g = this.duckNode.gain;
      g.cancelScheduledValues(now);
      g.setValueAtTime(g.value, now);
      g.linearRampToValueAtTime(level, now + sec);
    }

    stop(now, fade) {
      if (this.stopping) return;
      this.stopping = true;
      fade = Math.max(0.02, fade);
      for (const g of [this.bus.gain, this.send.gain]) {
        g.cancelScheduledValues(now);
        g.setValueAtTime(g.value, now);
        g.linearRampToValueAtTime(0, now + fade);
      }
      this.stopAt = now + fade + 0.05;
      for (const rec of this.nodes) {
        try { rec.src.stop(this.stopAt); } catch (e) { /* 已停止或未开始 */ }
      }
    }

    dead(now) {
      if (this.stopping) return now > this.stopAt + 0.1;
      if (this.seg === null && this.endTime < Infinity) {
        // 非循环曲：排程完毕且尾音结束
        if (!this.nodes.size || now > this.endTime + 6) { this.finished = true; return now > this.endTime; }
      }
      return false;
    }

    dispose() {
      for (const rec of this.nodes) { try { rec.src.stop(); } catch (e) { /* 忽略 */ } }
      this.nodes.clear();
      try { this.bus.disconnect(); this.send.disconnect(); this.duckNode.disconnect(); for (const f of this.eq) f.disconnect(); } catch (e) { /* 忽略 */ }
      for (const k in this.channels) { const c = this.channels[k]; try { c.input.disconnect(); if (c.pan) c.pan.disconnect(); c.sg.disconnect(); } catch (e) { /* 忽略 */ } }
    }
  }

  // ------------------------------------------------- 拨弦 / 打击类演奏法 --
  // 处理：扫弦（和弦依次拨出）、轮指（快速重复）、倚音、刮奏、按滑 / 揉弦 / 下滑（变速）
  function playPluck(tr, ch, def, it, seg, t, vel) {
    const ps = it.ps;
    const o = it.orn;
    const t1 = tr.tAt(seg, it.beat + it.dur);
    const durS = Math.max(0.05, t1 - tr.tAt(seg, it.beat));
    const ring = def.ring === undefined ? 0.5 : def.ring;
    const fkOf = p => def.name + '|' + sampleKeyPitch(def, p);
    const brightLp = def.velLp ? def.velLp[0] + def.velLp[1] * vel : null;
    const r = tr.rnd;
    const holdFor = d => (def.ringAll ? null : d + ring);
    // 刮奏：在本音之前快速拨过音阶
    if (it.run && it.run.length) {
      const n = it.run.length;
      const span = Math.min(0.42, 0.045 * n);
      it.run.forEach((p, k) => {
        const tk = t - span + (k * span) / n;
        tr.playBuffer(ch, fkOf(p), Math.max(tr.eng.offline ? 0 : tr.ctx.currentTime, tk), vel * (0.35 + 0.45 * k / n), { def, dur: holdFor(0.25), release: 0.4, lp: brightLp });
      });
    }
    if (it.gp !== undefined) {
      tr.playBuffer(ch, fkOf(it.gp), Math.max(0, t - 0.075), vel * 0.7, { def, dur: 0.09, release: 0.05, lp: brightLp });
    }
    // 弯音（按滑、揉弦、下滑）
    let bend = null;
    if (o.slide || o.vib || o.fall || def.attackBend) {
      bend = (param, t0, rate) => {
        if (o.slide) {
          param.setValueAtTime(rate * Math.pow(2, -(def.slideSemi || 1.6) / 12), t0);
          param.setValueAtTime(rate * Math.pow(2, -(def.slideSemi || 1.6) / 12), t0 + 0.05);
          param.exponentialRampToValueAtTime(rate, t0 + 0.2);
        } else if (def.attackBend) {
          // 拨弦瞬间张力略高：音高先略高再回落
          param.setValueAtTime(rate * Math.pow(2, def.attackBend / 1200), t0);
          param.exponentialRampToValueAtTime(rate, t0 + 0.09);
        }
        if (o.vib) {
          // 揉弦：以小段折线近似正弦（playbackRate 不便接 LFO 时也可用）
          const depth = (def.vibCents || 22) * o.vib / 1200;
          const rateHz = def.vibRate || 5.5;
          const start = t0 + Math.min(0.25, durS * 0.3);
          const end = t0 + Math.min(durS + ring, 4);
          let k = 0;
          for (let tt = start; tt < end; tt += 0.5 / rateHz, k++) {
            const sgn = k % 2 ? -1 : 1;
            const amt = Math.min(1, (tt - start) / 0.3);
            param.linearRampToValueAtTime(rate * (1 + sgn * depth * amt * 0.69), tt + 0.25 / rateHz);
          }
          param.linearRampToValueAtTime(rate, end + 0.05);
        }
        if (o.fall) {
          const fs = t0 + durS * 0.55;
          param.setValueAtTime(rate, fs);
          param.exponentialRampToValueAtTime(rate * Math.pow(2, -1.5 / 12), t0 + durS);
        }
      };
    }
    const strum = def.strum === undefined ? 0.016 : def.strum;
    if (o.trem) {
      // 轮指 / 扫轮：在时值内快速重复，前一下被后一下掐断
      const rateHz = def.tremRate || 14;
      const n = Math.max(2, Math.round(durS * rateHz));
      const step = durS / n;
      let prev = [];
      for (let k = 0; k < n; k++) {
        const tk = t + k * step + (r() - 0.5) * 0.006;
        const pk = it.tp !== undefined && def.trill && k % 2 ? [it.tp] : ps;
        const vk = vel * (k === 0 ? 1 : (0.62 + 0.18 * ((k % 4) === 0 ? 1 : (k % 2 ? 0.2 : 0.6)) + 0.1 * r()));
        for (const pv of prev) { try { pv.g.gain.setTargetAtTime(0, tk, 0.006); pv.src.stop(tk + 0.06); } catch (e) { /* 忽略 */ } }
        prev = [];
        pk.forEach((p, j) => {
          const h = tr.playBuffer(ch, fkOf(p), tk + j * strum * 0.5, vk, { def, dur: k === n - 1 ? holdFor(step) : step + 0.08, release: k === n - 1 ? 0.5 : 0.05, lp: brightLp });
          if (h) prev.push(h);
        });
      }
      return;
    }
    ps.forEach((p, j) => {
      tr.playBuffer(ch, fkOf(p), t + j * strum, vel * (j === ps.length - 1 ? 1 : 0.85), { def, dur: holdFor(durS), release: def.release || 0.35, lp: brightLp, bend: j === ps.length - 1 ? bend : null });
    });
  }

  // ====================================================== 离线渲染（测试） ==
  async function renderOffline(key, seconds, opts) {
    opts = opts || {};
    const sr = opts.sampleRate || 44100;
    const OAC = window.OfflineAudioContext || window.webkitOfflineAudioContext;
    const len = Math.round(sr * seconds);
    const ctx = new OAC(2, len, sr);
    const tPrep = nowMs();
    await prepare(key);
    const prepMs = nowMs() - tPrep;
    const t0 = nowMs();
    const eng = new Engine(ctx, ctx.destination, { offline: true, volume: opts.volume === undefined ? 1 : opts.volume, stems: opts.stems });
    if (opts.raw) {
      // 测试：绕过压缩 / 限幅，测量混音本身的电平
      eng.mix.disconnect(); eng.mix.connect(eng.out);
    }
    await eng.play(key, { fade: 0, fadeIn: 0, at: 0 });
    let schedMs;
    let buffer;
    if (opts.incremental === false) {
      eng.scheduleUntil(seconds);
      schedMs = nowMs() - t0;
      buffer = await ctx.startRendering();
    } else {
      // 与实时播放相同：每 0.25 秒暂停一次，只排程前瞻窗口内的音符（图中节点数与实时一致，
      // 已结束的节点也会被断开），渲染耗时 ≈ 实时播放时音频线程的负载
      const STEP = 0.25, q = 128 / sr;
      eng.scheduleUntil(LOOKAHEAD);
      let ts = STEP;
      const hook = () => {
        if (ts >= seconds) return;
        const at = Math.round(ts / q) * q;
        ctx.suspend(at).then(() => {
          eng.scheduleUntil(at + LOOKAHEAD);
          ts += STEP; hook();
          ctx.resume();
        });
      };
      hook();
      schedMs = nowMs() - t0;
      buffer = await ctx.startRendering();
    }
    const ms = nowMs() - t0;
    eng.dispose();
    let peak = 0, sum = 0, nan = 0;
    for (let c = 0; c < buffer.numberOfChannels; c++) {
      const d = buffer.getChannelData(c);
      for (let i = 0; i < d.length; i++) {
        const v = d[i];
        if (v !== v) { nan++; continue; }
        const a = v < 0 ? -v : v;
        if (a > peak) peak = a;
        sum += v * v;
      }
    }
    const rms = Math.sqrt(sum / (len * buffer.numberOfChannels));
    return { key, buffer, ms, prepMs, schedMs, peak, rms, nan, sr, seconds };
  }

  // ============================================================== 导出 ==
  SG.Music = {
    version: 2,
    INST, PIECES,
    defineInst, add, variant, resolve, compile, compileAsync, prepare, prepareSync,
    get(key) { return PIECES[key] || null; },
    keys() { return Object.keys(PIECES).filter(k => !PIECES[k]._derived); },
    // 第四版：注销曲目（君主乐章同时最多 4 套，AUDIO-V4 §A11）连同它的派生版本；正在播放的曲目由调用者避开
    remove(key) {
      if (!PIECES[key]) return false;
      for (const k of Object.keys(PIECES)) if (k === key || PIECES[k]._base === key) { delete PIECES[k]; delete COMPILED[k]; }
      return true;
    },
    // 曲目的主音音级（0 = C … 11 = B）
    tonic(key) { const C = compile(key); return C ? C.tonicPc : null; },
    validate(key) { const C = compile(key); return C ? C.errors.slice() : ['未知曲目 ' + key]; },
    duration(key) { const C = compile(key); return C ? { intro: C.introDur, loop: C.loopDur, total: C.introDur + C.loopDur } : null; },
    Engine,
    renderOffline,
    cultureFallback: CULTURE_FALLBACK,
    // 供乐器模块使用的工具
    util: { rng, hash, mtof, keyToMidi, ctxRes, nowMs },
    get sampleStats() { return { count: SAMPLES.size, floats: sampleTotal, jobs: jobs.length }; },
    _samples: SAMPLES,
  };
})();

;
/* ==== js/music-inst.js ==== */
'use strict';
/* ==========================================================================
   背景音乐 · 乐器（全部程序合成）
   三类乐器：
   1) 采样型（type 'sample'）：在 JS 里按音高预渲染一次，缓存为 AudioBuffer。
      - 拨弦：扩展 Karplus-Strong（三角 + 滤波噪声激励、拨弦位置梳状、一阶全通微调音高、
        环路低通控制高频衰减、多弦组微失谐、琴体共鸣峰、西塔尔式“贾瓦里”蜂鸣）
        古筝 琵琶 古琴 中阮 扬琴 · 日本筝 · 伽倻琴 · 竖琴 / 里拉琴 · 乌德 桑图尔 卡龙 · 西塔尔 坦布拉 · 冬不拉 · 拨奏低音
      - 打击：模态合成（非谐分音 + 击打噪声 + 音高滑移）
        编钟 定音鼓 · 大鼓 堂鼓 太鼓 · 京锣 小锣 抄锣 钹 · 拍板 木鱼 梆子 ·
        达夫鼓 达布卡 塔布拉 · 杖鼓 北 钲 小金 · 甘美兰（萨隆 金德尔 博南 克农 肯普尔 大锣）肯当 ·
        框鼓 战鼓 指钹 宝思兰 萨满鼓 马蹄
   2) 连奏型（type 'legato'）：单音乐句实时合成——PeriodicWave 振荡器 + 揉弦 LFO（接 detune，单位音分）
      + 滑音 / 倚音 / 颤音的频率自动化 + 弓噪 / 气声（带通噪声，可随音高）+ 共鸣峰滤波链
        二胡 奚琴 卡曼恰 马头琴 大提琴 · 笛子 箫 尺八 筱笛 大笒 奈伊 班苏里 苏林 哨笛 ·
        唢呐 觱篥 阿夫洛斯 风笛 祖尔纳 · 罗马号角 圆号 · 呼麦泛音
   3) 复音型（type 'poly'）：弦乐垫音、低音弦乐、笙、合唱、铜管组、持续低音、喉音低吟、合成低音
   每种乐器的 gain / pan / rev 是缺省混音参数，可被乐曲的声部设置覆盖。
   ========================================================================== */
(function () {
  const SG = window.SG;
  const MU = SG.Music;
  if (!MU) return;
  const { rng, mtof, ctxRes } = MU.util;
  const def = MU.defineInst;
  const TAU = Math.PI * 2;

  // ========================================================= JS 端 DSP 工具 ==
  const SIN_N = 8192;
  const SIN = new Float32Array(SIN_N + 1);
  for (let i = 0; i <= SIN_N; i++) SIN[i] = Math.sin(TAU * i / SIN_N);

  // RBJ 双二阶滤波系数
  function biq(type, f, sr, q, gainDb) {
    const w = TAU * Math.min(f, sr * 0.45) / sr, cw = Math.cos(w), sw = Math.sin(w);
    const al = sw / (2 * (q || 0.707));
    const A = Math.pow(10, (gainDb || 0) / 40);
    let b0, b1, b2, a0, a1, a2;
    switch (type) {
      case 'lp': b0 = (1 - cw) / 2; b1 = 1 - cw; b2 = b0; a0 = 1 + al; a1 = -2 * cw; a2 = 1 - al; break;
      case 'hp': b0 = (1 + cw) / 2; b1 = -(1 + cw); b2 = b0; a0 = 1 + al; a1 = -2 * cw; a2 = 1 - al; break;
      case 'bp': b0 = al; b1 = 0; b2 = -al; a0 = 1 + al; a1 = -2 * cw; a2 = 1 - al; break;
      default:   // peaking
        b0 = 1 + al * A; b1 = -2 * cw; b2 = 1 - al * A; a0 = 1 + al / A; a1 = -2 * cw; a2 = 1 - al / A;
    }
    return [b0 / a0, b1 / a0, b2 / a0, a1 / a0, a2 / a0];
  }
  function filt(d, c) {
    let x1 = 0, x2 = 0, y1 = 0, y2 = 0;
    const [b0, b1, b2, a1, a2] = c;
    for (let i = 0; i < d.length; i++) {
      const x = d[i];
      const y = b0 * x + b1 * x1 + b2 * x2 - a1 * y1 - a2 * y2;
      x2 = x1; x1 = x; y2 = y1; y1 = y;
      d[i] = y;
    }
    return d;
  }
  function dcBlock(d, sr, fc) {
    const R = Math.exp(-TAU * (fc || 25) / sr);
    let x1 = 0, y1 = 0;
    for (let i = 0; i < d.length; i++) { const y = d[i] - x1 + R * y1; x1 = d[i]; y1 = y; d[i] = y; }
    return d;
  }
  function normalize(d, peak) {
    let m = 0;
    for (let i = 0; i < d.length; i++) { const a = Math.abs(d[i]); if (a > m) m = a; }
    if (m > 1e-9) { const g = peak / m; for (let i = 0; i < d.length; i++) d[i] *= g; }
    return d;
  }
  function fadeOut(d, sr, sec) {
    const n = Math.min(d.length, Math.round(sr * sec));
    for (let i = 0; i < n; i++) d[d.length - 1 - i] *= i / n;
    return d;
  }
  function trimSilence(d, sr, thresh) {
    // 去掉尾部低于阈值的部分（节省内存）
    let last = d.length - 1;
    const th = thresh || 2e-4;
    while (last > sr * 0.05 && Math.abs(d[last]) < th) last--;
    const n = Math.min(d.length, last + Math.round(sr * 0.02));
    return n < d.length ? fadeOut(d.slice(0, n), sr, 0.02) : d;
  }

  // ===================================================== Karplus-Strong 拨弦 ==
  // o：t60（220Hz 时的衰减秒数）t60k（随音高缩放指数）damp（环路一阶低通系数，越大越暗）
  //    pick（拨弦位置 0..0.5）bright（激励噪声亮度 0..1）tri / noise（激励成分）click（指甲 / 拨片声）
  //    body（[[频率, dB, Q], ...] 琴体共鸣）courses（[[音分, 增益], ...] 多弦组）buzz（贾瓦里蜂鸣）dur
  function* ksRender(a, o) {
    const sr = a.sr, f = a.freq;
    const dur = Math.min(o.dur || 2, (o.durK ? o.durK * Math.pow(220 / f, 0.5) : 99));
    const N = Math.round(sr * Math.max(0.2, dur));
    const out = new Float32Array(N);
    const r = rng(a.seed);
    const courses = o.courses || [[0, 1]];
    const t60 = Math.max(0.15, Math.min(12, o.t60 * Math.pow(220 / f, o.t60k === undefined ? 0.5 : o.t60k)));
    for (let cI = 0; cI < courses.length; cI++) {
      const cf = f * Math.pow(2, courses[cI][0] / 1200);
      const P = sr / cf;
      const da = o.damp;
      const w = TAU * cf / sr;
      const pd = Math.atan2(da * Math.sin(w), 1 - da * Math.cos(w)) / w;
      const mag = (1 - da) / Math.sqrt(1 - 2 * da * Math.cos(w) + da * da);
      const total = P - pd;
      const L = Math.max(2, Math.floor(total - 0.5));
      const dl = total - L;
      const C = (1 - dl) / (1 + dl);
      const g = Math.min(0.99998, Math.pow(10, -3 / (t60 * cf)) / mag);
      const buf = new Float32Array(L);
      // 激励：拨弦位置的三角形 + 低通噪声（梳状滤波模拟拨弦位置）
      const pk = Math.max(1, Math.round((o.pick || 0.15) * L));
      const nz = new Float32Array(L);
      let lp = 0;
      const kb = o.bright === undefined ? 0.6 : o.bright;
      for (let i = 0; i < L; i++) { lp += (r() * 2 - 1 - lp) * kb; nz[i] = lp; }
      let mean = 0;
      for (let i = 0; i < L; i++) {
        const tri = i < pk ? i / pk : (L - i) / (L - pk);
        const nn = nz[i] - (i >= pk ? nz[i - pk] : 0);
        buf[i] = (o.tri === undefined ? 0.6 : o.tri) * tri + (o.noise === undefined ? 0.4 : o.noise) * nn;
        mean += buf[i];
      }
      mean /= L;
      let peak0 = 0;
      for (let i = 0; i < L; i++) { buf[i] -= mean; peak0 = Math.max(peak0, Math.abs(buf[i])); }
      const buzzTh = o.buzz ? o.buzz * peak0 : 0;
      const cg = courses[cI][1];
      let idx = 0, apx = 0, apy = 0, lpy = 0;
      for (let n = 0; n < N; n++) {
        const x = buf[idx];
        const ap = C * x + apx - C * apy; apx = x; apy = ap;
        lpy = (1 - da) * ap + da * lpy;
        let y = g * lpy;
        if (buzzTh && y > buzzTh) y = buzzTh + (y - buzzTh) * 0.12;
        buf[idx] = y;
        out[n] += x * cg;
        if (++idx === L) idx = 0;
        if ((n & 16383) === 16383) yield;
      }
    }
    // 拨片 / 指甲的瞬态
    if (o.click) {
      const cn = Math.round(sr * 0.006);
      const c = new Float32Array(cn);
      for (let i = 0; i < cn; i++) c[i] = (r() * 2 - 1) * Math.exp(-i / (cn * 0.25));
      filt(c, biq('hp', 2500, sr, 0.7));
      let pk = 0; for (let i = 0; i < 256 && i < N; i++) pk = Math.max(pk, Math.abs(out[i]));
      for (let i = 0; i < cn && i < N; i++) out[i] += c[i] * o.click * (pk || 1);
    }
    // 预加重：琴码处的受力 ≈ 弦位移的导数，高次谐波更明亮
    if (o.emph) { let x1 = 0; for (let i = 0; i < N; i++) { const x = out[i]; out[i] = x - o.emph * x1; x1 = x; } }
    if (o.body) for (const b of o.body) filt(out, biq('pk', b[0], sr, b[2], b[1]));
    if (o.lpf) filt(out, biq('lp', o.lpf, sr, 0.6));
    dcBlock(out, sr, o.hpf || 30);
    yield;
    normalize(out, 0.9);
    return trimSilence(fadeOut(out, sr, 0.05), sr);
  }

  // =========================================================== 模态合成 ==
  // partials：[[频率比, 振幅, t60, 起音秒?], ...]；o.glide = [比例, 时间常数]（音高滑移：正 = 由高落下）
  function* modalRender(a, o) {
    const sr = a.sr;
    const f0 = (a.freq || o.f0) * (o.fvar ? 1 + (rng(a.seed + 7)() - 0.5) * o.fvar : 1);
    const N = Math.round(sr * o.dur);
    const out = new Float32Array(N);
    const r = rng(a.seed);
    const gl = o.glide || null;
    const kg = gl ? Math.exp(-1 / (gl[1] * sr)) : 1;
    for (const p of o.partials) {
      const fr = f0 * p[0] * (o.jitter ? 1 + (r() - 0.5) * o.jitter : 1);
      if (fr >= sr * 0.48) continue;
      const amp = p[1] * (o.ampVar ? 1 + (r() - 0.5) * o.ampVar : 1);
      const k = Math.exp(-6.9 / (p[2] * sr));
      const att = Math.max(1, Math.round((p[3] || o.attack || 0.0005) * sr));
      let ph = r(), e = amp, gd = gl ? gl[0] : 0;
      const inc0 = fr / sr;
      for (let n = 0; n < N; n++) {
        const inc = gl ? inc0 * (1 + gd) : inc0;
        if (gl) gd *= kg;
        ph += inc; if (ph >= 1) ph -= 1;
        const x = ph * SIN_N, xi = x | 0;
        const s = SIN[xi] + (SIN[xi + 1] - SIN[xi]) * (x - xi);
        out[n] += s * e * (n < att ? n / att : 1);
        e *= k;
        if (e < 1e-5 && n > att) break;
      }
      yield;
    }
    // 击打噪声
    if (o.strike) {
      const s = o.strike;   // [振幅, 带通中心, Q, 衰减秒]
      const n = Math.min(N, Math.round(sr * s[3] * 6));
      const c = new Float32Array(n);
      for (let i = 0; i < n; i++) c[i] = (r() * 2 - 1) * Math.exp(-i / (sr * s[3]));
      filt(c, biq('bp', s[1], sr, s[2]));
      for (let i = 0; i < n; i++) out[i] += c[i] * s[0] * 4;
    }
    if (o.hpf) filt(out, biq('hp', o.hpf, sr, 0.7));
    if (o.lpf) filt(out, biq('lp', o.lpf, sr, 0.7));
    dcBlock(out, sr, 20);
    yield;
    normalize(out, o.norm || 0.9);
    return trimSilence(fadeOut(out, sr, 0.04), sr);
  }

  // =========================================================== 膜鸣鼓 ==
  // o：f0, bend（起始频率倍数）, tau（滑落时间常数）, t60, modes [[比, 振幅, t60]],
  //    skin [振幅, 中心, Q, 衰减]（鼓皮噪声）, click [振幅, 衰减], thump（低频噪声）, rise（音高上滑，塔布拉 ge）
  function* drumRender(a, o) {
    const sr = a.sr;
    const r = rng(a.seed);
    const vv = a.variant || 0;
    const f0 = (a.freq || o.f0) * (1 + (r() - 0.5) * (o.fvar === undefined ? 0.04 : o.fvar));
    const N = Math.round(sr * o.dur);
    const out = new Float32Array(N);
    const parts = [[1, 1, o.t60]].concat(o.modes || []);
    const kTau = Math.exp(-1 / ((o.tau || 0.03) * sr));
    const kRise = o.rise ? Math.exp(-1 / (o.rise[1] * sr)) : 1;
    for (const p of parts) {
      const k = Math.exp(-6.9 / (p[2] * sr));
      let e = p[1] * (1 + (r() - 0.5) * 0.12), ph = r() * 0.25, b = (o.bend || 1) - 1, rs = o.rise ? o.rise[0] : 0;
      const att = Math.round(sr * 0.0008);
      for (let n = 0; n < N; n++) {
        const fr = f0 * p[0] * (1 + b) * (1 + (o.rise ? o.rise[0] - rs : 0));
        b *= kTau; if (o.rise) rs *= kRise;
        ph += fr / sr; if (ph >= 1) ph -= 1;
        const x = ph * SIN_N, xi = x | 0;
        out[n] += (SIN[xi] + (SIN[xi + 1] - SIN[xi]) * (x - xi)) * e * (n < att ? n / att : 1);
        e *= k;
        if (e < 1e-5) break;
      }
      yield;
    }
    if (o.skin) {
      const s = o.skin;
      const n = Math.min(N, Math.round(sr * s[3] * 7));
      const c = new Float32Array(n);
      for (let i = 0; i < n; i++) c[i] = (r() * 2 - 1) * Math.exp(-i / (sr * s[3]));
      filt(c, biq('bp', s[1] * (1 + (r() - 0.5) * 0.1), sr, s[2]));
      for (let i = 0; i < n; i++) out[i] += c[i] * s[0] * 3;
    }
    if (o.thump) {
      const n = Math.min(N, Math.round(sr * 0.12));
      const c = new Float32Array(n);
      for (let i = 0; i < n; i++) c[i] = (r() * 2 - 1) * Math.exp(-i / (sr * 0.02));
      filt(c, biq('lp', 180, sr, 0.7)); filt(c, biq('lp', 180, sr, 0.7));
      for (let i = 0; i < n; i++) out[i] += c[i] * o.thump * 6;
    }
    if (o.click) {
      const n = Math.min(N, Math.round(sr * o.click[1] * 6));
      const c = new Float32Array(n);
      for (let i = 0; i < n; i++) c[i] = (r() * 2 - 1) * Math.exp(-i / (sr * o.click[1]));
      filt(c, biq('hp', o.click[2] || 2000, sr, 0.7));
      for (let i = 0; i < n; i++) out[i] += c[i] * o.click[0];
    }
    if (o.jingle) {
      // 铃片 / 铁片：高频金属噪声 + 少量随机分音
      const j = o.jingle;   // [振幅, 衰减秒]
      const n = Math.min(N, Math.round(sr * j[1] * 6));
      const c = new Float32Array(n);
      for (let i = 0; i < n; i++) {
        const t = i / sr;
        c[i] = (r() * 2 - 1) * Math.exp(-t / j[1]) * (0.6 + 0.4 * Math.sin(TAU * 31 * t + vv));
      }
      filt(c, biq('bp', 7200, sr, 1.4)); filt(c, biq('hp', 3500, sr, 0.7));
      for (let i = 0; i < n; i++) out[i] += c[i] * j[0] * 5;
    }
    if (o.lpf) filt(out, biq('lp', o.lpf, sr, 0.7));
    if (o.peaks) for (const b of o.peaks) filt(out, biq('pk', b[0], sr, b[2], b[1]));
    dcBlock(out, sr, 20);
    yield;
    normalize(out, 0.9);
    return trimSilence(fadeOut(out, sr, 0.02), sr);
  }

  // 定义采样型乐器的便捷函数
  function ks(name, o, extra) {
    return def(name, Object.assign({ type: 'sample', sr: o.sr || 32000, render: a => ksRender(a, o) }, extra));
  }
  function modal(name, o, extra) {
    return def(name, Object.assign({ type: 'sample', sr: o.sr || 32000, render: a => modalRender(a, o) }, extra));
  }
  // 多种击法（art）的打击乐器：arts = { art: 参数 }
  function kit(name, arts, extra) {
    return def(name, Object.assign({
      type: 'sample', sr: extra && extra.sr || 32000, variants: 3, pitchless: !(extra && extra.pitched),
      render: a => {
        const o = arts[a.art] || arts[0] || arts[Object.keys(arts)[0]];
        return o.modal ? modalRender(a, o) : drumRender(a, o);
      },
    }, extra));
  }

  // ================================================================ 拨弦 ==
  ks('zheng', { emph: 0.6, t60: 3.4, t60k: 0.45, damp: 0.1, pick: 0.12, bright: 0.72, tri: 0.55, noise: 0.5, click: 0.18,
    body: [[180, 4, 1.1], [420, 2.5, 1.4], [1250, 2, 1.2], [3300, 3, 1.4]], dur: 3.4 },
  { gain: 0.5, rev: 0.32, ring: 1.0, attackBend: 7, vibCents: 24, vibRate: 5.6, tremRate: 13, slideSemi: 2, velLp: [3000, 9000], label: '古筝' });

  ks('pipa', { emph: 0.7, t60: 1.25, t60k: 0.4, damp: 0.06, pick: 0.085, bright: 0.9, tri: 0.35, noise: 0.7, click: 0.3,
    body: [[270, 4, 1.4], [900, 2, 1.2], [2500, 4, 1.8]], dur: 2.0 },
  { gain: 0.46, rev: 0.24, ring: 0.3, attackBend: 6, tremRate: 17, strum: 0.012, vibCents: 18, slideSemi: 1.5, velLp: [3400, 9000], label: '琵琶' });

  ks('qin', { emph: 0.2, t60: 6, t60k: 0.35, damp: 0.36, pick: 0.17, bright: 0.35, tri: 0.85, noise: 0.2, click: 0.04,
    body: [[110, 4, 0.9], [320, 3, 1.1], [900, -2, 1]], dur: 4.5 },
  { gain: 0.62, rev: 0.4, ring: 2.0, vibCents: 18, vibRate: 4.2, slideSemi: 2, label: '古琴' });

  ks('ruan', { emph: 0.35, t60: 2.0, t60k: 0.4, damp: 0.22, pick: 0.2, bright: 0.5, tri: 0.7, noise: 0.35, click: 0.1,
    body: [[140, 4, 1], [600, 2, 1.1], [2000, -2, 1]], dur: 2.6 },
  { gain: 0.5, rev: 0.22, ring: 0.4, strum: 0.014, tremRate: 12, label: '中阮' });

  ks('yangqin', { emph: 0.5, t60: 2.8, t60k: 0.4, damp: 0.05, pick: 0.11, bright: 0.95, tri: 0.25, noise: 0.45, click: 0.35,
    courses: [[-2, 1], [0, 1], [2.5, 0.9]], body: [[320, 2, 1], [2100, 3, 1.4]], dur: 3 },
  { gain: 0.4, rev: 0.3, ring: 1.0, tremRate: 12, label: '扬琴' });

  ks('koto', { emph: 0.7, t60: 1.9, t60k: 0.45, damp: 0.09, pick: 0.075, bright: 0.85, tri: 0.45, noise: 0.6, click: 0.28,
    body: [[250, 3, 1.2], [1500, 4, 1.4], [3500, 2, 2]], dur: 2.6 },
  { gain: 0.5, rev: 0.32, ring: 0.6, attackBend: 10, vibCents: 26, vibRate: 5, slideSemi: 1, tremRate: 12, velLp: [3200, 9000], label: '筝（日本）' });

  ks('gayageum', { emph: 0.35, t60: 2.5, t60k: 0.5, damp: 0.3, pick: 0.2, bright: 0.48, tri: 0.8, noise: 0.3, click: 0.06,
    body: [[200, 4, 1], [700, 3, 1.2], [1800, 1, 1]], dur: 3.2 },
  { gain: 0.6, rev: 0.32, ring: 0.8, attackBend: 5, vibCents: 42, vibRate: 4.4, slideSemi: 1.5, label: '伽倻琴' });

  ks('harp', { emph: 0.3, t60: 2.3, t60k: 0.5, damp: 0.28, pick: 0.25, bright: 0.45, tri: 0.85, noise: 0.2, click: 0.05,
    body: [[220, 3, 1], [900, 2, 1]], dur: 3.2 },
  { gain: 0.55, rev: 0.36, ring: 1.2, strum: 0.03, label: '竖琴 / 里拉琴' });

  ks('oud', { emph: 0.45, t60: 0.95, t60k: 0.3, damp: 0.17, pick: 0.12, bright: 0.7, tri: 0.5, noise: 0.6, click: 0.3,
    courses: [[0, 1], [2.5, 0.8]], body: [[110, 5, 1], [240, 4, 1.2], [1100, 2, 1], [3000, -3, 1]], dur: 1.8 },
  { gain: 0.55, rev: 0.25, ring: 0.2, tremRate: 15, strum: 0.012, slideSemi: 1, vibCents: 16, label: '乌德琴' });

  ks('santur', { emph: 0.5, t60: 2.6, t60k: 0.4, damp: 0.05, pick: 0.1, bright: 0.95, tri: 0.2, noise: 0.45, click: 0.4,
    courses: [[-2, 1], [0, 1], [1.5, 1], [3, 0.9]], body: [[300, 2, 1], [2000, 3, 1.5]], dur: 3 },
  { gain: 0.38, rev: 0.32, ring: 1.0, tremRate: 12, label: '桑图尔' });

  ks('qanun', { emph: 0.55, t60: 1.7, t60k: 0.45, damp: 0.08, pick: 0.1, bright: 0.85, tri: 0.4, noise: 0.5, click: 0.3,
    courses: [[-1.5, 1], [0, 1], [1.5, 1]], body: [[250, 3, 1], [1200, 2, 1]], dur: 2.4 },
  { gain: 0.42, rev: 0.3, ring: 0.6, tremRate: 14, label: '卡龙琴' });

  ks('sitar', { emph: 0.55, t60: 3.2, t60k: 0.4, damp: 0.09, pick: 0.06, bright: 0.9, tri: 0.4, noise: 0.5, click: 0.25, buzz: 0.22,
    body: [[350, 3, 1], [1800, 4, 1.5], [4200, 2, 2]], dur: 3.2 },
  { gain: 0.42, rev: 0.32, ring: 1.0, slideSemi: 2, vibCents: 30, vibRate: 4.8, label: '西塔尔' });

  ks('tanpura', { emph: 0.4, t60: 6, t60k: 0.2, damp: 0.12, pick: 0.15, bright: 0.7, tri: 0.6, noise: 0.4, click: 0.05, buzz: 0.16,
    body: [[180, 3, 1], [1500, 3, 1.2]], dur: 5 },
  { gain: 0.42, rev: 0.38, ringAll: true, label: '坦布拉（持续音）' });

  ks('dombra', { emph: 0.6, t60: 0.75, t60k: 0.3, damp: 0.1, pick: 0.1, bright: 0.85, tri: 0.4, noise: 0.6, click: 0.3,
    body: [[180, 4, 1], [800, 3, 1.2], [2600, 2, 1.5]], dur: 1.3 },
  { gain: 0.48, rev: 0.22, ring: 0.15, strum: 0.01, tremRate: 14, label: '冬不拉 / 托布秀尔' });

  ks('pizz', { emph: 0.2, t60: 0.6, t60k: 0.25, damp: 0.3, pick: 0.2, bright: 0.45, tri: 0.8, noise: 0.25, click: 0.05,
    body: [[100, 4, 1], [400, 2, 1]], dur: 1.3, sr: 24000 },
  { gain: 0.62, rev: 0.25, ring: 0.12, sr: 24000, label: '弦乐拨奏 / 低音' });

  // ============================================================ 定音打击 ==
  // 编钟：椭圆截面、一钟双音（第二基音小三度上方）、非谐分音
  modal('bianzhong', { dur: 3.6, attack: 0.001, jitter: 0.004, partials: [
    [0.9985, 1, 2.8], [1.0015, 0.35, 2.4], [1.19, 0.16, 1.9], [2.42, 0.5, 1.3], [2.93, 0.24, 1.0], [4.16, 0.22, 0.6], [5.43, 0.12, 0.42], [6.8, 0.08, 0.3]],
    strike: [0.12, 2800, 1.2, 0.008] }, { gain: 0.42, rev: 0.45, ring: 2.5, label: '编钟' });
  // 定音鼓（现代管弦乐低音支撑）
  modal('timpani', { sr: 22050, dur: 2.6, attack: 0.002, glide: [0.03, 0.06], partials: [
    [1, 1, 2.2], [1.5, 0.45, 1.4], [1.99, 0.3, 1.0], [2.44, 0.15, 0.7], [2.9, 0.1, 0.5], [0.52, 0.18, 0.4]],
    strike: [0.35, 400, 0.8, 0.012] }, { gain: 0.6, rev: 0.3, ring: 2, label: '定音鼓' });
  // 甘美兰：萨隆（硬槌、成对微失谐产生 ombak 波动）、金德尔（软槌、共鸣管）、博南 / 克农（壶锣）
  modal('saron', { dur: 2.4, attack: 0.0008, partials: [
    [0.994, 1, 2.2], [1.006, 0.8, 2.2], [2.76, 0.28, 0.8], [2.79, 0.2, 0.8], [5.4, 0.1, 0.3]], strike: [0.25, 3500, 1, 0.006] },
  { gain: 0.42, rev: 0.36, ring: 1.6, label: '萨隆' });
  modal('gender', { dur: 3.6, attack: 0.003, partials: [
    [0.996, 1, 3.4], [1.004, 0.7, 3.4], [2.83, 0.12, 1.1], [4.1, 0.05, 0.5]], strike: [0.05, 1200, 1, 0.01] },
  { gain: 0.48, rev: 0.4, ring: 2.2, label: '金德尔' });
  modal('bonang', { dur: 1.9, attack: 0.001, partials: [
    [0.997, 1, 1.5], [1.003, 0.6, 1.5], [1.51, 0.25, 0.8], [2.02, 0.35, 0.9], [2.9, 0.2, 0.5], [3.95, 0.1, 0.3]], strike: [0.18, 2600, 1, 0.006] },
  { gain: 0.4, rev: 0.34, ring: 1.0, label: '博南' });
  modal('kenong', { dur: 3.2, attack: 0.002, partials: [
    [0.9975, 1, 2.6], [1.0025, 0.7, 2.6], [1.52, 0.2, 1.4], [2.03, 0.3, 1.2], [3.0, 0.12, 0.6]], strike: [0.1, 1800, 1, 0.008] },
  { gain: 0.42, rev: 0.4, ring: 2.0, label: '克农' });
  modal('kempul', { sr: 24000, dur: 4.5, attack: 0.004, partials: [
    [0.994, 1, 4.0], [1.006, 0.8, 4.0], [1.47, 0.35, 2.2], [2.08, 0.3, 1.8], [2.74, 0.2, 1.2], [3.6, 0.1, 0.8]], strike: [0.06, 900, 1, 0.01] },
  { gain: 0.5, rev: 0.4, ring: 3, label: '肯普尔' });
  modal('gongageng', { sr: 22050, dur: 7, attack: 0.02, partials: [
    [0.9925, 1, 7.5], [1.0075, 0.85, 7.5], [1.46, 0.3, 4.5], [2.02, 0.35, 4], [2.48, 0.18, 3], [2.95, 0.15, 2.4], [4.1, 0.08, 1.6]], strike: [0.03, 300, 1, 0.02] },
  { gain: 0.7, rev: 0.45, ring: 5, label: '甘美兰大锣' });
  // 塔布拉右鼓（达扬）定音的“纳”：近谐波分音
  modal('dayan', { dur: 1.1, attack: 0.0006, partials: [
    [1, 1, 0.9], [2, 0.6, 0.7], [3, 0.45, 0.55], [4, 0.28, 0.4], [5, 0.18, 0.3]], strike: [0.25, 3200, 1, 0.004] },
  { gain: 0.42, rev: 0.22, ring: 0.6, label: '塔布拉（右鼓）' });

  // ================================================================ 鼓 ==
  const WOOD = (f1, f2, d1) => ({ modal: true, dur: 0.22, attack: 0.0003, partials: [[1, 1, d1 || 0.06], [f2 / f1, 0.5, (d1 || 0.06) * 0.6], [3.9, 0.15, 0.02]], f0: f1, strike: [0.25, 4000, 1, 0.003], hpf: 300 });
  kit('dagu', {
    0: { f0: 60, bend: 1.7, tau: 0.035, t60: 1.1, modes: [[1.59, 0.3, 0.35], [2.14, 0.16, 0.25], [2.3, 0.12, 0.2]], skin: [0.3, 900, 0.8, 0.05], thump: 0.5, click: [0.1, 0.004, 2500], dur: 1.6 },
    1: WOOD(950, 1550, 0.05),
  }, { gain: 0.8, rev: 0.28, label: '大鼓' });
  kit('tanggu', {
    0: { f0: 150, bend: 1.4, tau: 0.03, t60: 0.5, modes: [[1.59, 0.35, 0.2], [2.14, 0.2, 0.15]], skin: [0.35, 1500, 0.9, 0.035], click: [0.15, 0.003, 3000], dur: 0.9 },
    1: WOOD(1300, 2300, 0.04),
  }, { gain: 0.6, rev: 0.25, label: '堂鼓' });
  kit('taiko', {
    0: { f0: 70, bend: 1.55, tau: 0.04, t60: 1.3, modes: [[1.59, 0.3, 0.4], [2.14, 0.18, 0.3], [2.65, 0.08, 0.2]], skin: [0.35, 700, 0.8, 0.06], thump: 0.6, click: [0.12, 0.004, 2000], dur: 1.8 },
    1: WOOD(1700, 2900, 0.04),
    2: { f0: 340, bend: 1.15, tau: 0.02, t60: 0.2, modes: [[1.59, 0.3, 0.1]], skin: [0.6, 2200, 1, 0.025], click: [0.2, 0.002, 3500], dur: 0.4 },
  }, { gain: 0.8, rev: 0.3, label: '太鼓' });
  kit('wardrum', {
    0: { f0: 52, bend: 1.8, tau: 0.045, t60: 1.2, modes: [[1.59, 0.25, 0.4], [2.14, 0.14, 0.3]], skin: [0.25, 600, 0.8, 0.07], thump: 0.7, dur: 1.8 },
    1: WOOD(800, 1350, 0.05),
  }, { gain: 0.8, rev: 0.3, label: '战鼓' });
  // 锣钹：京锣（音高下滑）、小锣（音高上扬）、抄锣（长鸣）、钹
  kit('luo', {
    0: { modal: true, dur: 3.6, attack: 0.001, glide: [0.09, 0.35], f0: 215, jitter: 0.01, partials: [
      [1, 1, 3.2], [1.42, 0.6, 2.6], [2.04, 0.4, 2.2], [2.6, 0.35, 1.6], [3.3, 0.25, 1.2], [4.1, 0.2, 0.9], [5.2, 0.15, 0.6], [6.5, 0.1, 0.5], [7.9, 0.07, 0.35]],
      strike: [0.5, 3000, 0.7, 0.03] },
  }, { gain: 0.5, rev: 0.36, variants: 2, label: '京锣' });
  kit('xiaoluo', {
    0: { modal: true, dur: 1.5, attack: 0.0008, glide: [-0.07, 0.12], f0: 760, jitter: 0.01, partials: [
      [1, 1, 1.1], [1.5, 0.3, 0.6], [2.3, 0.25, 0.4], [3.4, 0.12, 0.25]], strike: [0.25, 4000, 1, 0.01] },
  }, { gain: 0.36, rev: 0.3, pan: 0.3, variants: 2, label: '小锣' });
  (function () {
    // 抄锣：大量随机非谐分音，高频分音起音更慢（“涌起”），长鸣
    const pr = rng(4242), ps = [[0.5, 0.5, 6, 0.01]];
    for (let i = 0; i < 46; i++) { const fr = 1 + Math.pow(pr(), 1.6) * 34; ps.push([fr, 0.9 / Math.sqrt(fr), 6.5 - fr * 0.13, 0.02 + fr * 0.012]); }
    kit('tamtam', { 0: { modal: true, sr: 24000, dur: 6.5, f0: 110, partials: ps, jitter: 0.004, strike: [0.25, 600, 0.6, 0.03], hpf: 60 } },
      { gain: 0.55, rev: 0.5, sr: 24000, variants: 1, label: '抄锣' });
    const cp = [];
    for (let i = 0; i < 40; i++) { const fr = 1 + pr() * 2.6; cp.push([fr, 0.6 + pr() * 0.4, 0.7 + pr() * 1.0]); }
    kit('bo', {
      0: { modal: true, dur: 2.2, f0: 3100, partials: cp, jitter: 0.01, strike: [1.2, 5500, 0.5, 0.06], hpf: 900 },
      1: { modal: true, dur: 0.3, f0: 3100, partials: cp.map(p => [p[0], p[1], 0.12]), jitter: 0.01, strike: [1.2, 5000, 0.6, 0.03], hpf: 900 },
    }, { gain: 0.36, rev: 0.32, pan: -0.15, variants: 2, label: '钹' });
  })();
  kit('ban', { 0: WOOD(1250, 2900, 0.05), 1: WOOD(1050, 2500, 0.04) }, { gain: 0.36, rev: 0.22, pan: -0.25, label: '拍板' });
  kit('muyu', { 0: WOOD(700, 1650, 0.12), 1: WOOD(540, 1300, 0.12) }, { gain: 0.4, rev: 0.25, pan: 0.2, label: '木鱼' });
  kit('bangzi', { 0: WOOD(1850, 3600, 0.09) }, { gain: 0.32, rev: 0.22, pan: 0.3, label: '梆子' });
  // 达夫鼓（铁环铃片）：0 中心低音 dum，1 边缘 tak，2 无铃片
  kit('daf', {
    0: { f0: 72, bend: 1.3, tau: 0.03, t60: 0.65, modes: [[1.59, 0.25, 0.25]], skin: [0.3, 500, 0.8, 0.05], jingle: [0.12, 0.12], dur: 0.9 },
    1: { f0: 290, bend: 1.1, tau: 0.015, t60: 0.15, modes: [[1.59, 0.3, 0.08]], skin: [0.5, 1800, 1, 0.025], jingle: [0.3, 0.14], dur: 0.6 },
    2: { f0: 85, bend: 1.3, tau: 0.03, t60: 0.5, modes: [[1.59, 0.25, 0.2]], skin: [0.3, 700, 0.8, 0.04], dur: 0.7 },
  }, { gain: 0.6, rev: 0.25, label: '达夫鼓' });
  kit('darbuka', {
    0: { f0: 95, bend: 1.25, tau: 0.025, t60: 0.55, modes: [[1.59, 0.25, 0.2], [2.14, 0.12, 0.12]], skin: [0.2, 800, 0.8, 0.03], dur: 0.8 },
    1: { f0: 520, bend: 1.05, tau: 0.01, t60: 0.2, modes: [[1.59, 0.4, 0.12], [2.14, 0.2, 0.08]], skin: [0.45, 3000, 1, 0.012], click: [0.3, 0.002, 4000], dur: 0.4 },
    2: { f0: 470, bend: 1.05, tau: 0.01, t60: 0.12, modes: [[1.59, 0.3, 0.08]], skin: [0.35, 2600, 1, 0.01], dur: 0.3 },
  }, { gain: 0.55, rev: 0.22, label: '达布卡鼓' });
  // 塔布拉左鼓（巴扬）：0 ge（掌根推压，音高上扬）1 ke（闷击）
  kit('bayan', {
    0: { f0: 88, bend: 1.0, rise: [0.28, 0.12], t60: 0.75, modes: [[2.0, 0.12, 0.3]], skin: [0.15, 500, 0.8, 0.03], dur: 1.0 },
    1: { f0: 120, bend: 1.2, tau: 0.01, t60: 0.08, skin: [0.6, 900, 0.8, 0.02], dur: 0.25 },
  }, { gain: 0.6, rev: 0.2, label: '塔布拉（左鼓）' });
  // 朝鲜杖鼓：0 宫（鼓槌，低圆）1 德（细鞭，清脆）2 双面齐击
  kit('janggu', {
    0: { f0: 105, bend: 1.25, tau: 0.03, t60: 0.5, modes: [[1.59, 0.3, 0.2], [2.14, 0.15, 0.12]], skin: [0.25, 700, 0.8, 0.04], thump: 0.2, dur: 0.8 },
    1: { f0: 320, bend: 1.08, tau: 0.01, t60: 0.13, modes: [[1.59, 0.3, 0.08]], skin: [0.7, 2600, 1, 0.012], click: [0.35, 0.0015, 4000], dur: 0.35 },
    2: { f0: 110, bend: 1.25, tau: 0.03, t60: 0.45, modes: [[2.9, 0.3, 0.12]], skin: [0.6, 2200, 0.9, 0.02], click: [0.3, 0.002, 4000], thump: 0.2, dur: 0.8 },
  }, { gain: 0.55, rev: 0.25, label: '杖鼓' });
  kit('buk', {
    0: { f0: 84, bend: 1.45, tau: 0.035, t60: 0.65, modes: [[1.59, 0.3, 0.25], [2.14, 0.15, 0.2]], skin: [0.3, 800, 0.8, 0.05], thump: 0.45, dur: 1.0 },
    1: WOOD(1100, 1900, 0.04),
  }, { gain: 0.7, rev: 0.28, label: '北（朝鲜鼓）' });
  kit('jing', {
    0: { modal: true, sr: 24000, dur: 5.5, attack: 0.012, glide: [-0.012, 0.6], f0: 142, partials: [
      [0.994, 1, 5.2], [1.006, 0.8, 5.2], [1.5, 0.3, 3.4], [2.01, 0.35, 3], [2.47, 0.15, 2.2], [3.1, 0.1, 1.4], [4.2, 0.05, 0.9]], strike: [0.03, 400, 1, 0.02] },
  }, { gain: 0.6, rev: 0.45, sr: 24000, variants: 1, label: '钲（朝鲜大锣）' });
  kit('kkwaeng', {
    0: { modal: true, dur: 1.0, f0: 1180, partials: [[1, 1, 0.7], [1.44, 0.6, 0.5], [2.1, 0.5, 0.4], [2.9, 0.3, 0.3], [3.7, 0.2, 0.2]], strike: [0.4, 5000, 1, 0.004] },
    1: { modal: true, dur: 0.2, f0: 1180, partials: [[1, 1, 0.08], [1.44, 0.6, 0.06], [2.1, 0.5, 0.05], [2.9, 0.3, 0.04]], strike: [0.4, 5000, 1, 0.003] },
  }, { gain: 0.26, rev: 0.25, pan: 0.35, label: '小金' });
  // 肯当（甘美兰手鼓）：0 低音 dhung 1 拍击 tak 2 中音 thung
  kit('kendang', {
    0: { f0: 82, bend: 1.15, tau: 0.03, t60: 0.45, modes: [[1.59, 0.25, 0.2]], skin: [0.2, 600, 0.8, 0.03], dur: 0.7 },
    1: { f0: 460, bend: 1.05, tau: 0.01, t60: 0.08, skin: [0.7, 2400, 1, 0.012], click: [0.25, 0.002, 4000], dur: 0.25 },
    2: { f0: 210, bend: 1.08, tau: 0.02, t60: 0.3, modes: [[1.59, 0.3, 0.15]], skin: [0.3, 1200, 0.8, 0.02], dur: 0.5 },
  }, { gain: 0.55, rev: 0.22, label: '肯当鼓' });
  kit('frame', {
    0: { f0: 82, bend: 1.3, tau: 0.03, t60: 0.6, modes: [[1.59, 0.25, 0.22]], skin: [0.35, 650, 0.8, 0.045], dur: 0.9 },
    1: { f0: 260, bend: 1.08, tau: 0.012, t60: 0.14, skin: [0.55, 1700, 1, 0.02], dur: 0.4 },
  }, { gain: 0.6, rev: 0.26, label: '框鼓' });
  kit('bodhran', {
    0: { f0: 68, bend: 1.3, tau: 0.03, t60: 0.38, modes: [[1.59, 0.25, 0.16]], skin: [0.5, 600, 0.7, 0.04], thump: 0.25, dur: 0.6 },
    1: { f0: 92, bend: 1.2, tau: 0.02, t60: 0.25, modes: [[1.59, 0.25, 0.12]], skin: [0.5, 900, 0.7, 0.03], dur: 0.45 },
    2: WOOD(1200, 2100, 0.03),
  }, { gain: 0.62, rev: 0.24, label: '宝思兰鼓' });
  // 小军鼓（凯尔特风笛鼓队）：短促鼓皮 + 宽带响弦噪声；0 正击 1 轻击 / 装饰
  kit('snare', {
    0: { f0: 190, bend: 1.15, tau: 0.01, t60: 0.16, modes: [[1.59, 0.4, 0.09], [2.14, 0.25, 0.07]], skin: [0.9, 3600, 0.55, 0.055], click: [0.35, 0.002, 5000], dur: 0.45 },
    1: { f0: 190, bend: 1.1, tau: 0.008, t60: 0.07, skin: [0.65, 4200, 0.6, 0.03], click: [0.2, 0.0015, 5000], dur: 0.28 },
  }, { gain: 0.3, rev: 0.2, pan: 0.12, label: '小军鼓' });
  kit('shamandrum', {
    0: { f0: 58, bend: 1.25, tau: 0.04, t60: 0.95, modes: [[1.59, 0.25, 0.3], [2.14, 0.12, 0.2]], skin: [0.3, 500, 0.7, 0.05], jingle: [0.05, 0.22], thump: 0.35, dur: 1.3 },
    1: { f0: 160, bend: 1.1, tau: 0.02, t60: 0.2, skin: [0.4, 1200, 0.8, 0.03], jingle: [0.1, 0.18], dur: 0.6 },
  }, { gain: 0.66, rev: 0.32, label: '萨满鼓' });
  kit('hoof', {
    0: { modal: true, dur: 0.16, f0: 560, partials: [[1, 1, 0.05], [2.2, 0.4, 0.03], [0.22, 0.6, 0.05]], strike: [0.25, 1500, 0.8, 0.004], hpf: 80 },
  }, { gain: 0.36, rev: 0.18, pan: 0.15, variants: 4, label: '马蹄' });
  kit('crotala', {
    0: { modal: true, dur: 1.2, f0: 2300, partials: [[1, 1, 0.9], [2.4, 0.5, 0.6], [3.9, 0.3, 0.4], [5.2, 0.2, 0.3]], strike: [0.2, 6000, 1, 0.003] },
  }, { gain: 0.22, rev: 0.3, pan: 0.35, variants: 2, label: '指钹' });

  // ===================================================== 实时合成：通用件 ==
  // PeriodicWave（每个 AudioContext 缓存）
  function wave(ctx, name, harm, n) {
    const R = ctxRes(ctx);
    if (R.waves[name]) return R.waves[name];
    const N = n || 48;
    const re = new Float32Array(N + 1), im = new Float32Array(N + 1);
    for (let k = 1; k <= N; k++) im[k] = harm(k);
    const w = ctx.createPeriodicWave(re, im);
    R.waves[name] = w;
    return w;
  }

  function biquadNode(ctx, type, f, q, g) {
    const b = ctx.createBiquadFilter();
    b.type = type; b.frequency.value = f; b.Q.value = q === undefined ? 0.707 : q;
    if (g !== undefined) b.gain.value = g;
    return b;
  }

  // 自动化：按时间顺序追加，保证时间严格递增
  function Auto(param) { this.p = param; this.t = -1; }
  Auto.prototype.set = function (v, t) { t = Math.max(t, this.t + 1e-4, 0); this.p.setValueAtTime(v, t); this.t = t; };
  Auto.prototype.lin = function (v, t) { t = Math.max(t, this.t + 1e-4, 0); this.p.linearRampToValueAtTime(v, t); this.t = t; };
  Auto.prototype.exp = function (v, t) { t = Math.max(t, this.t + 1e-4, 0); this.p.exponentialRampToValueAtTime(Math.max(1e-4, v), t); this.t = t; };

  const SEMI = Math.pow(2, 1 / 12);

  // ------------------------------------------------- 连奏乐句（单音乐器） --
  // P：wave 名 + harm(k) 谐波振幅；level；attack；release；dip（换弓 / 吐音时的音量下陷）；
  //    port（普通连音滑动时长）；bigSlide（大跳 / 标 / 的滑音时长）；vibRate；vib（音分）；vibDeep；vibDelay；
  //    trem（与颤音同步的音量起伏）；noise {amp, f, q, track, chiff}；filters [[type, f, Q, gain]]；
  //    bright {base, vel, q}（随力度与音高的动态低通，铜管 / 双簧）；scoop（起音由低滑入的音分）；
  //    autoGrace（风笛：每次重新起音前自动加高音装饰）；detune2（第二振荡器，合奏 / 双管）
  function legato(P) {
    return function (tr, ch, notes, r) {
      const ctx = tr.ctx;
      const n0 = notes[0], nl = notes[notes.length - 1];
      const t0 = n0.t, tEnd = nl.t + nl.d;
      const rel = P.release || 0.15;
      const stopT = tEnd + rel * 3 + 0.08;
      const lvl = v => P.level * Math.pow(Math.min(1.2, v), P.velCurve || 1.25);
      const nodes = [];
      const osc = ctx.createOscillator();
      osc.setPeriodicWave(wave(ctx, P.wave, P.harm, P.nh));
      const amp = ctx.createGain(); amp.gain.value = 0;
      osc.connect(amp);
      let osc2 = null;
      if (P.detune2) {
        osc2 = ctx.createOscillator(); osc2.setPeriodicWave(wave(ctx, P.wave, P.harm, P.nh));
        osc2.detune.value = P.detune2;
        const g2 = ctx.createGain(); g2.gain.value = P.mix2 === undefined ? 0.7 : P.mix2;
        osc2.connect(g2); g2.connect(amp); nodes.push(g2);
      }
      const head = ctx.createGain();
      let tail = head;
      for (const F of (P.filters || [])) { const b = biquadNode(ctx, F[0], F[1], F[2], F[3]); tail.connect(b); tail = b; nodes.push(b); }
      let bright = null;
      if (P.bright) { bright = biquadNode(ctx, 'lowpass', 2000, P.bright.q || 0.8); tail.connect(bright); tail = bright; nodes.push(bright); }
      tail.connect(ch.input);
      amp.connect(head);
      nodes.push(amp, head);
      // 颤音 LFO（音分）
      const lfo = ctx.createOscillator();
      lfo.frequency.value = (P.vibRate || 5.5) * (0.93 + r() * 0.14);
      const vib = ctx.createGain(); vib.gain.value = 0;
      lfo.connect(vib); vib.connect(osc.detune); if (osc2) vib.connect(osc2.detune);
      nodes.push(vib);
      // 缓慢的音高漂移（人味）
      const drift = ctx.createOscillator(); drift.frequency.value = 0.25 + r() * 0.35;
      const dg = ctx.createGain(); dg.gain.value = P.drift === undefined ? 3 : P.drift;
      drift.connect(dg); dg.connect(osc.detune); if (osc2) dg.connect(osc2.detune);
      nodes.push(dg);
      let tremG = null;
      if (P.trem) { tremG = ctx.createGain(); tremG.gain.value = 0; lfo.connect(tremG); tremG.connect(amp.gain); nodes.push(tremG); }
      // 气声 / 弓噪
      let ns = null, nf = null, ng = null;
      if (P.noise) {
        const R = ctxRes(ctx);
        ns = ctx.createBufferSource(); ns.buffer = R.noise; ns.loop = true;
        nf = biquadNode(ctx, 'bandpass', P.noise.f || 2500, P.noise.q || 1);
        ng = ctx.createGain(); ng.gain.value = 0;
        ns.connect(nf); nf.connect(ng); ng.connect(P.noise.post ? ch.input : head);
        nodes.push(nf, ng);
      }
      const fA = new Auto(osc.frequency), aA = new Auto(amp.gain), vA = new Auto(vib.gain);
      const f2A = osc2 ? new Auto(osc2.frequency) : null;
      const nA = ng ? new Auto(ng.gain) : null;
      const nfA = (nf && P.noise.track) ? new Auto(nf.frequency) : null;
      const bA = bright ? new Auto(bright.frequency) : null;
      const tA = tremG ? new Auto(tremG.gain) : null;
      const F = (v, t, kind) => {
        if (kind === 'exp') { fA.exp(v, t); if (f2A) f2A.exp(v, t); if (nfA) nfA.exp(v * P.noise.track, t); }
        else { fA.set(v, t); if (f2A) f2A.set(v, t); if (nfA) nfA.set(v * P.noise.track, t); }
      };
      const att = P.attack || 0.08;
      const dip = P.dip === undefined ? 0.3 : P.dip;
      const nAmt = P.noise ? P.noise.amp : 0;
      const chiff = P.noise && P.noise.chiff ? P.noise.chiff : 0;
      const brightAt = (f, v, k) => Math.min(16000, f * (P.bright.base + P.bright.vel * v) * k + (P.bright.add || 0));
      let prevF = n0.f, prevL = 0;
      aA.set(0, t0 - 0.002); vA.set(0, t0 - 0.002);
      if (nA) nA.set(0, t0 - 0.002);
      if (tA) tA.set(0, t0 - 0.002);
      // 风笛装饰音：缺省为“1”上方 autoGrace 个半音；声部可用 grace（半音数）按本曲调高另设（如 1=D 时高音 G = 17）
      const gSemi = ch.V && ch.V.grace !== undefined ? ch.V.grace : P.autoGrace;
      const graceF = P.autoGrace ? (tr.C.piece._keyMidi !== undefined ? mtof(tr.C.piece._keyMidi + gSemi) : 0) : 0;
      for (let i = 0; i < notes.length; i++) {
        const n = notes[i], o = n.orn || {};
        const ti = n.t, d = Math.max(0.03, n.d);
        const L = lvl(n.v);
        const prev = i > 0 ? notes[i - 1] : null;
        const tied = prev && prev.orn && prev.orn.tie;
        // ---- 音高
        if (i === 0) {
          if (o.slide || o.gliss) { F(n.f / Math.pow(SEMI, o.gliss ? 5 : 2), ti); F(n.f / Math.pow(SEMI, o.gliss ? 5 : 2), ti + 0.02); F(n.f, ti + (o.gliss ? 0.32 : 0.16), 'exp'); }
          else if (n.gp !== undefined) { const fg = mtof(n.gp); F(fg, ti); F(fg, ti + 0.055); F(n.f, ti + 0.08, 'exp'); }
          else if (P.scoop) { F(n.f * Math.pow(2, -P.scoop / 1200), ti); F(n.f, ti + 0.07, 'exp'); }
          else F(n.f, ti);
        } else {
          const iv = Math.abs(Math.log2(n.f / prevF) * 12);
          if (P.autoGrace && !tied && graceF) {
            let gF = graceF; while (gF < n.f * 1.05) gF *= 2;
            F(prevF, ti - 0.04); F(gF, ti - 0.035); F(gF, ti - 0.004); F(n.f, ti);
          } else if (n.gp !== undefined) {
            const fg = mtof(n.gp);
            F(prevF, ti - 0.012); F(fg, ti); F(fg, ti + 0.05); F(n.f, ti + 0.075, 'exp');
          } else if (o.slide || o.gliss || iv >= 4.5) {
            const gt = o.gliss ? 0.32 : (o.slide ? (P.bigSlide || 0.14) : (P.bigSlide || 0.14) * 0.6);
            F(prevF, ti - gt * 0.35); F(n.f, ti + gt * 0.65, 'exp');
          } else if (iv > 0.05) {
            const gt = P.port || 0.045;
            F(prevF, ti - gt * 0.5); F(n.f, ti + gt * 0.5, 'exp');
          }
        }
        // 颤音 / 打音（trill）：在本音与上方邻音之间快速交替
        if (o.trem && n.tp !== undefined) {
          const ft = mtof(n.tp);
          const rate = P.trillRate || 9;
          let k = 0;
          for (let tt = ti + 0.06; tt < ti + d - 0.08; tt += 0.5 / rate, k++) {
            F(k % 2 ? n.f : ft, tt); F(k % 2 ? n.f : ft, tt + 0.5 / rate - 0.012);
          }
          F(n.f, ti + d - 0.06);
        }
        if (o.fall) { F(n.f, ti + d * 0.6); F(n.f / Math.pow(SEMI, 3), ti + d, 'exp'); }
        // ---- 音量
        if (i === 0) {
          const pk = o.acc ? L * 1.35 : L * 1.06;
          aA.lin(pk, ti + att);
          aA.lin(L, ti + att + 0.12);
        } else if (tied || P.autoGrace) {
          aA.lin(L, ti + 0.06);
        } else {
          aA.lin(prevL, ti - 0.025);
          aA.lin(prevL * (1 - dip), ti + 0.012);
          aA.lin(o.acc ? L * 1.3 : L, ti + Math.min(att, 0.07));
          if (o.acc) aA.lin(L, ti + 0.2);
        }
        let endL = L;
        if (o.swell) { aA.lin(L * 1.5, ti + d * 0.92); endL = L * 1.5; }
        else if (d > 1.0 && P.shape !== false) { aA.lin(L * 1.1, ti + d * 0.55); aA.lin(L * 0.94, ti + d - 0.03); endL = L * 0.94; }
        if (o.fall) { aA.lin(endL, ti + d * 0.6); aA.lin(endL * 0.25, ti + d); endL *= 0.25; }
        prevL = endL; prevF = o.fall ? n.f / Math.pow(SEMI, 3) : n.f;
        // ---- 颤音深度：长音才展开
        const depth = (o.vib ? (P.vibDeep || P.vib * 2) : P.vib) || 0;
        const vd = P.vibDelay === undefined ? 0.18 : P.vibDelay;
        vA.lin(depth * 0.15, ti + 0.02);
        if (d > vd + 0.12) { vA.lin(depth * 0.3, ti + vd); vA.lin(depth, ti + Math.min(d - 0.02, vd + 0.35)); }
        if (tA) { tA.lin(0, ti + 0.02); if (d > vd + 0.12) tA.lin(P.trem * L, ti + Math.min(d - 0.02, vd + 0.35)); }
        // ---- 气声：起音时更多（chiff）
        if (nA) {
          if (i === 0 || (!tied && !P.autoGrace)) { nA.lin(nAmt * L + chiff * L, ti + 0.012); nA.lin(nAmt * L, ti + 0.07); }
          else nA.lin(nAmt * L, ti + 0.05);
          if (d > 0.4) nA.lin(nAmt * L * (o.swell ? 1.3 : 0.9), ti + d - 0.02);
        }
        // ---- 动态亮度
        if (bA) {
          const fb = n.f;
          if (i === 0 || (!tied && !P.autoGrace)) {
            bA.set(Math.max(80, brightAt(fb, n.v, 0.45)), ti);
            bA.exp(brightAt(fb, n.v, o.acc ? 1.8 : 1.35), ti + Math.min(0.06, d * 0.5));
            bA.exp(brightAt(fb, n.v, 1.0), ti + Math.min(0.32, d * 0.9));
          } else bA.exp(brightAt(fb, n.v, 1.0), ti + 0.05);
          if (o.swell) bA.exp(brightAt(fb, n.v * 1.4, 1.2), ti + d * 0.9);
        }
      }
      // 收尾
      aA.lin(prevL, tEnd);
      aA.lin(0, tEnd + rel);
      if (nA) { nA.lin(0, tEnd + rel * 0.8); }
      vA.lin(0, tEnd + rel);
      const srcs = [osc, lfo, drift];
      if (osc2) srcs.push(osc2);
      const tS = Math.max(0, t0 - 0.002);
      if (ns) { srcs.push(ns); try { ns.start(tS, r() * 1.5); } catch (e) { ns.start(tS); } }
      for (const s of srcs) { if (s !== ns) s.start(tS); s.stop(stopT); }
      tr.track(osc, nodes);
      for (const s of srcs) if (s !== osc) tr.track(s, null);
    };
  }

  // 谐波形状
  const ripple = (k, a, s) => 1 + a * Math.sin(k * s + 0.7);
  const H = {
    bowed: k => Math.pow(k, -1.05) * ripple(k, 0.35, 1.7),
    bowedSoft: k => Math.pow(k, -1.35) * ripple(k, 0.3, 2.3),
    flute: k => [0, 1, 0.48, 0.3, 0.13, 0.09, 0.055, 0.04, 0.025, 0.018][k] || 0.01 / k,
    fluteBuzz: k => ([0, 1, 0.5, 0.32, 0.14, 0.1, 0.06, 0.045, 0.03, 0.022][k] || 0) + (k >= 6 && k <= 22 ? 0.028 / (1 + (k - 11) * (k - 11) / 30) : 0),
    pure: k => [0, 1, 0.16, 0.1, 0.04, 0.02][k] || 0,
    reed: k => Math.pow(k, -0.62) * ripple(k, 0.25, 2.9),
    reedNasal: k => Math.pow(k, -0.5) * (k % 2 ? 1 : 0.55),
    brass: k => Math.pow(k, -1.0),
    sheng: k => Math.pow(k, -0.78) * (k % 2 ? 1 : 1.12),
  };

  // ---------------------------------------------------------- 弓弦乐器 --
  def('erhu', { type: 'legato', gain: 1, rev: 0.32, label: '二胡', phrase: legato({
    wave: 'erhu', harm: H.bowed, level: 0.2, attack: 0.09, release: 0.16, dip: 0.28, port: 0.05, bigSlide: 0.16,
    vibRate: 6.1, vib: 16, vibDeep: 36, vibDelay: 0.16, drift: 4,
    noise: { amp: 0.09, f: 2600, q: 0.8, chiff: 0.25 },
    filters: [['highpass', 280, 0.7], ['peaking', 850, 1.3, 6], ['peaking', 2700, 2, 5], ['peaking', 1600, 3, -3], ['lowpass', 6500, 0.6]] }) });
  def('haegeum', { type: 'legato', gain: 1, rev: 0.3, label: '奚琴', phrase: legato({
    wave: 'haegeum', harm: k => Math.pow(k, -0.95) * ripple(k, 0.45, 2.1), level: 0.19, attack: 0.1, release: 0.18, dip: 0.3, port: 0.06, bigSlide: 0.2,
    vibRate: 4.6, vib: 22, vibDeep: 55, vibDelay: 0.25, drift: 6,
    noise: { amp: 0.14, f: 2200, q: 0.7, chiff: 0.3 },
    filters: [['highpass', 320, 0.7], ['peaking', 1100, 1.6, 7], ['peaking', 3000, 2, 4], ['lowpass', 6000, 0.6]] }) });
  def('kamancheh', { type: 'legato', gain: 1, rev: 0.32, label: '卡曼恰', phrase: legato({
    wave: 'kamancheh', harm: H.bowed, level: 0.2, attack: 0.1, release: 0.18, dip: 0.25, port: 0.05, bigSlide: 0.15,
    vibRate: 5.6, vib: 18, vibDeep: 34, vibDelay: 0.2,
    noise: { amp: 0.08, f: 2400, q: 0.8, chiff: 0.2 },
    filters: [['highpass', 220, 0.7], ['peaking', 700, 1.2, 5], ['peaking', 2200, 1.8, 4], ['lowpass', 5500, 0.6]] }) });
  def('morin', { type: 'legato', gain: 1, rev: 0.36, label: '马头琴', phrase: legato({
    wave: 'morin', harm: H.bowedSoft, level: 0.24, attack: 0.14, release: 0.25, dip: 0.22, port: 0.07, bigSlide: 0.2,
    vibRate: 5.0, vib: 18, vibDeep: 40, vibDelay: 0.25, drift: 5,
    noise: { amp: 0.12, f: 1800, q: 0.6, chiff: 0.3 },
    filters: [['highpass', 120, 0.7], ['peaking', 480, 1.2, 5], ['peaking', 1500, 1.5, 3], ['lowpass', 4200, 0.6]] }) });
  def('cello', { type: 'legato', gain: 1, rev: 0.36, label: '大提琴', phrase: legato({
    wave: 'cello', harm: k => Math.pow(k, -1.1) * ripple(k, 0.3, 1.3), level: 0.22, attack: 0.12, release: 0.22, dip: 0.2, port: 0.05, bigSlide: 0.12,
    vibRate: 5.4, vib: 14, vibDeep: 26, vibDelay: 0.2,
    noise: { amp: 0.05, f: 2000, q: 0.7, chiff: 0.15 },
    filters: [['highpass', 60, 0.7], ['peaking', 250, 1, 4], ['peaking', 1200, 1.4, 3], ['lowpass', 4000, 0.6]] }) });

  // ---------------------------------------------------------- 吹管乐器 --
  def('dizi', { type: 'legato', gain: 1, rev: 0.34, label: '笛子', phrase: legato({
    wave: 'dizi', harm: H.fluteBuzz, level: 0.17, attack: 0.04, release: 0.1, dip: 0.55, port: 0.03, bigSlide: 0.1,
    vibRate: 5.2, vib: 10, vibDeep: 24, vibDelay: 0.22, trem: 0.1, drift: 3, trillRate: 11,
    noise: { amp: 0.16, f: 1, q: 5, track: 2.0, chiff: 0.6 },
    filters: [['highpass', 400, 0.7], ['peaking', 3800, 1.5, 4], ['lowpass', 9000, 0.6]] }) });
  def('xiao', { type: 'legato', gain: 1, rev: 0.38, label: '箫', phrase: legato({
    wave: 'xiao', harm: H.pure, level: 0.24, attack: 0.09, release: 0.18, dip: 0.4, port: 0.05, bigSlide: 0.14,
    vibRate: 4.6, vib: 9, vibDeep: 22, vibDelay: 0.3, trem: 0.12, drift: 3,
    noise: { amp: 0.3, f: 1, q: 3.5, track: 1.0, chiff: 0.5 },
    filters: [['highpass', 200, 0.7], ['lowpass', 5000, 0.6]] }) });
  def('shakuhachi', { type: 'legato', gain: 1, rev: 0.4, label: '尺八', phrase: legato({
    wave: 'shaku', harm: k => [0, 1, 0.22, 0.12, 0.05, 0.025][k] || 0, level: 0.24, attack: 0.1, release: 0.2, dip: 0.5, port: 0.06, bigSlide: 0.22,
    vibRate: 4.2, vib: 6, vibDeep: 30, vibDelay: 0.45, trem: 0.16, drift: 6, scoop: 40,
    noise: { amp: 0.42, f: 1, q: 2.6, track: 1.0, chiff: 1.3 },
    filters: [['highpass', 220, 0.7], ['peaking', 1800, 1, 3], ['lowpass', 6000, 0.6]] }) });
  def('shinobue', { type: 'legato', gain: 1, rev: 0.34, label: '筱笛', phrase: legato({
    wave: 'shino', harm: H.flute, level: 0.15, attack: 0.03, release: 0.1, dip: 0.6, port: 0.03, bigSlide: 0.12,
    vibRate: 5.6, vib: 8, vibDeep: 26, vibDelay: 0.25, trem: 0.1, trillRate: 12,
    noise: { amp: 0.22, f: 1, q: 4, track: 2.0, chiff: 0.7 },
    filters: [['highpass', 600, 0.7], ['peaking', 4500, 1.2, 3], ['lowpass', 10000, 0.6]] }) });
  def('daegeum', { type: 'legato', gain: 1, rev: 0.4, label: '大笒', phrase: legato({
    wave: 'daegeum', harm: H.fluteBuzz, level: 0.2, attack: 0.1, release: 0.2, dip: 0.45, port: 0.06, bigSlide: 0.24,
    vibRate: 4.2, vib: 14, vibDeep: 48, vibDelay: 0.3, trem: 0.14, drift: 5, scoop: 30,
    noise: { amp: 0.28, f: 1, q: 3.5, track: 1.5, chiff: 0.8 },
    filters: [['highpass', 260, 0.7], ['peaking', 3000, 1.4, 4], ['lowpass', 7000, 0.6]] }) });
  def('ney', { type: 'legato', gain: 1, rev: 0.4, label: '奈伊笛', phrase: legato({
    wave: 'ney', harm: k => [0, 1, 0.3, 0.18, 0.08, 0.05, 0.03][k] || 0, level: 0.22, attack: 0.12, release: 0.2, dip: 0.45, port: 0.06, bigSlide: 0.2,
    vibRate: 5.0, vib: 10, vibDeep: 30, vibDelay: 0.3, trem: 0.14, drift: 4, scoop: 25,
    noise: { amp: 0.5, f: 1, q: 2.4, track: 1.0, chiff: 0.9 },
    filters: [['highpass', 240, 0.7], ['peaking', 1400, 1, 3], ['lowpass', 6000, 0.6]] }) });
  def('bansuri', { type: 'legato', gain: 1, rev: 0.38, label: '班苏里笛', phrase: legato({
    wave: 'bansuri', harm: k => [0, 1, 0.3, 0.16, 0.07, 0.04][k] || 0, level: 0.22, attack: 0.08, release: 0.18, dip: 0.45, port: 0.07, bigSlide: 0.22,
    vibRate: 5.2, vib: 8, vibDeep: 28, vibDelay: 0.3, trem: 0.12, drift: 3,
    noise: { amp: 0.32, f: 1, q: 3, track: 1.0, chiff: 0.6 },
    filters: [['highpass', 220, 0.7], ['lowpass', 6500, 0.6]] }) });
  def('suling', { type: 'legato', gain: 1, rev: 0.36, label: '苏林笛', phrase: legato({
    wave: 'suling', harm: H.flute, level: 0.18, attack: 0.05, release: 0.14, dip: 0.5, port: 0.04, bigSlide: 0.14,
    vibRate: 5.8, vib: 10, vibDeep: 26, vibDelay: 0.25, trem: 0.12,
    noise: { amp: 0.28, f: 1, q: 3.5, track: 1.0, chiff: 0.5 },
    filters: [['highpass', 300, 0.7], ['lowpass', 8000, 0.6]] }) });
  def('whistle', { type: 'legato', gain: 1, rev: 0.36, label: '哨笛', phrase: legato({
    wave: 'whistle', harm: k => [0, 1, 0.12, 0.06, 0.03][k] || 0, level: 0.2, attack: 0.04, release: 0.12, dip: 0.6, port: 0.025, bigSlide: 0.08,
    vibRate: 5.4, vib: 6, vibDeep: 18, vibDelay: 0.35, trem: 0.08, trillRate: 13,
    noise: { amp: 0.2, f: 1, q: 4, track: 1.0, chiff: 0.5 },
    filters: [['highpass', 300, 0.7], ['lowpass', 7000, 0.6]] }) });

  // 双簧 / 风笛
  def('suona', { type: 'legato', gain: 1, rev: 0.3, label: '唢呐', phrase: legato({
    wave: 'suona', harm: H.reed, level: 0.12, attack: 0.03, release: 0.09, dip: 0.45, port: 0.04, bigSlide: 0.14,
    vibRate: 6.4, vib: 14, vibDeep: 34, vibDelay: 0.15, drift: 4, trillRate: 10,
    noise: { amp: 0.05, f: 3000, q: 0.8, chiff: 0.2 },
    filters: [['highpass', 420, 0.7], ['peaking', 1300, 1.4, 7], ['peaking', 3100, 2, 5], ['lowpass', 7500, 0.6]],
    bright: { base: 3, vel: 6, q: 0.6, add: 600 } }) });
  def('piri', { type: 'legato', gain: 1, rev: 0.32, label: '觱篥', phrase: legato({
    wave: 'piri', harm: H.reedNasal, level: 0.13, attack: 0.05, release: 0.14, dip: 0.35, port: 0.06, bigSlide: 0.24,
    vibRate: 4.6, vib: 18, vibDeep: 55, vibDelay: 0.22, drift: 6, scoop: 50,
    noise: { amp: 0.06, f: 2500, q: 0.8, chiff: 0.2 },
    filters: [['highpass', 350, 0.7], ['peaking', 1000, 1.6, 6], ['peaking', 2500, 2, 4], ['lowpass', 6000, 0.6]],
    bright: { base: 2.5, vel: 4.5, q: 0.6, add: 500 } }) });
  def('aulos', { type: 'legato', gain: 1, rev: 0.34, label: '阿夫洛斯管', phrase: legato({
    wave: 'aulos', harm: H.reedNasal, level: 0.13, attack: 0.04, release: 0.12, dip: 0.35, port: 0.04, bigSlide: 0.12,
    vibRate: 5.4, vib: 8, vibDeep: 22, vibDelay: 0.3, detune2: 7, mix2: 0.5,
    noise: { amp: 0.06, f: 2600, q: 0.8, chiff: 0.25 },
    filters: [['highpass', 300, 0.7], ['peaking', 1200, 1.4, 5], ['lowpass', 5500, 0.6]],
    bright: { base: 2.5, vel: 4, q: 0.6, add: 400 } }) });
  def('zurna', { type: 'legato', gain: 1, rev: 0.3, label: '祖尔纳', phrase: legato({
    wave: 'zurna', harm: H.reed, level: 0.11, attack: 0.03, release: 0.09, dip: 0.4, port: 0.04, bigSlide: 0.14,
    vibRate: 6.6, vib: 12, vibDeep: 30, vibDelay: 0.15, trillRate: 11,
    noise: { amp: 0.05, f: 3200, q: 0.8, chiff: 0.2 },
    filters: [['highpass', 450, 0.7], ['peaking', 1500, 1.4, 7], ['peaking', 3400, 2, 5], ['lowpass', 8000, 0.6]],
    bright: { base: 3, vel: 6, q: 0.6, add: 700 } }) });
  def('chanter', { type: 'legato', gain: 1, rev: 0.3, label: '风笛（主管）', phrase: legato({
    wave: 'chanter', harm: k => Math.pow(k, -0.55) * ripple(k, 0.3, 2.2), level: 0.11, attack: 0.03, release: 0.06, dip: 0, port: 0.012,
    vibRate: 5, vib: 0, vibDeep: 0, drift: 1.5, autoGrace: 22, shape: false,
    noise: { amp: 0.03, f: 3000, q: 0.8 },
    filters: [['highpass', 500, 0.7], ['peaking', 1400, 1.2, 6], ['peaking', 3300, 2, 5], ['lowpass', 8500, 0.6]] }) });

  // 铜管
  def('cornu', { type: 'legato', gain: 1, rev: 0.4, label: '罗马号角', phrase: legato({
    wave: 'cornu', harm: H.brass, level: 0.2, attack: 0.06, release: 0.2, dip: 0.4, port: 0.05, bigSlide: 0.1,
    vibRate: 5, vib: 4, vibDeep: 14, vibDelay: 0.4, scoop: 45, detune2: 9, mix2: 0.6,
    filters: [['highpass', 90, 0.7], ['peaking', 900, 1, 3]],
    bright: { base: 2.2, vel: 5.5, q: 1.1, add: 200 } }) });
  def('horn', { type: 'legato', gain: 1, rev: 0.45, label: '圆号', phrase: legato({
    wave: 'horn', harm: H.brass, level: 0.22, attack: 0.1, release: 0.25, dip: 0.3, port: 0.06, bigSlide: 0.1,
    vibRate: 5, vib: 3, vibDeep: 10, vibDelay: 0.5, scoop: 20, detune2: 6, mix2: 0.8,
    filters: [['highpass', 70, 0.7], ['peaking', 500, 1, 3], ['lowpass', 3500, 0.5]],
    bright: { base: 1.6, vel: 3.6, q: 0.7, add: 150 } }) });

  // 呼麦泛音：固定的低音（声部 drone 参数）+ 极窄带通选出泛音，随旋律滑动
  def('overtone', { type: 'legato', gain: 1, rev: 0.4, label: '呼麦（泛音）', phrase: function (tr, ch, notes, r) {
    const ctx = tr.ctx;
    const n0 = notes[0], nl = notes[notes.length - 1];
    const t0 = n0.t, tEnd = nl.t + nl.d;
    const dp = ch.V.droneMidi !== undefined ? ch.V.droneMidi : (tr.C.piece._keyMidi - 24);
    const f0 = mtof(dp);
    // 带通中心对准最接近的泛音（真正的呼麦只能唱出持续音的泛音列）
    const harm = f => Math.max(2, Math.round(f / f0)) * f0;
    const h0 = harm(n0.f);
    const osc = ctx.createOscillator(); osc.type = 'sawtooth'; osc.frequency.value = f0;
    const bp = biquadNode(ctx, 'bandpass', h0, 28);
    const bp2 = biquadNode(ctx, 'bandpass', h0, 28);
    const g = ctx.createGain(); g.gain.value = 0;
    osc.connect(bp); bp.connect(bp2); bp2.connect(g); g.connect(ch.input);
    const fA = new Auto(bp.frequency), f2A = new Auto(bp2.frequency), gA = new Auto(g.gain);
    gA.set(0, t0); fA.set(h0, t0); f2A.set(h0, t0);
    let pf = h0;
    for (const n of notes) {
      const L = 2.4 * Math.pow(n.v, 1.2);
      const hf = harm(n.f);
      if (n !== n0) { fA.set(pf, n.t - 0.05); f2A.set(pf, n.t - 0.05); fA.exp(hf, n.t + 0.07); f2A.exp(hf, n.t + 0.07); }
      gA.lin(L, n.t + (n === n0 ? 0.25 : 0.08));
      gA.lin(L * 0.85, n.t + n.d - 0.02);
      pf = hf;
    }
    gA.lin(0, tEnd + 0.4);
    osc.start(t0); osc.stop(tEnd + 0.6);
    tr.track(osc, [bp, bp2, g]);
  } });

  // ------------------------------------------------------- 复音（垫音） --
  // P：oscs [[type|wave, 音分]], lp(f, v) 截止频率, q, attack, release, level, vib, formants, sub
  function poly(P) {
    return function (tr, ch, it, t, durS, vel, r) {
      const ctx = tr.ctx;
      const o = it.orn || {};
      const L = P.level * Math.pow(Math.min(1.2, vel), P.velCurve || 1.2) / Math.sqrt(Math.max(1, it.ps.length) * 0.7);
      const att = Math.min(P.attack, durS * 0.6);
      const rel = P.release;
      const end = t + durS;
      for (const p of it.ps) {
        const f = mtof(p);
        const g = ctx.createGain(); g.gain.value = 0;
        const lp = biquadNode(ctx, 'lowpass', P.lp(f, vel), P.q || 0.5);
        const nodes = [g, lp];
        let into = lp;
        if (P.formants) {
          const sum = ctx.createGain(); sum.gain.value = 1;
          for (const fm of P.formants) {
            const b = biquadNode(ctx, 'bandpass', fm[0], fm[0] / fm[2]);
            const bg = ctx.createGain(); bg.gain.value = fm[1];
            lp.connect(b); b.connect(bg); bg.connect(sum); nodes.push(b, bg);
          }
          into = sum; nodes.push(sum);
        }
        into.connect(g); g.connect(ch.input);
        const lfo = ctx.createOscillator(); lfo.frequency.value = (P.vibRate || 5) * (0.9 + r() * 0.2);
        const vg = ctx.createGain(); vg.gain.value = P.vib || 0;
        lfo.connect(vg); nodes.push(vg);
        const srcs = [lfo];
        for (const oc of P.oscs) {
          const os = ctx.createOscillator();
          if (typeof oc[0] === 'string') os.type = oc[0];
          else os.setPeriodicWave(wave(ctx, oc[0].name, oc[0].harm));
          os.frequency.value = f * (oc[2] || 1);
          os.detune.value = oc[1] + (r() - 0.5) * 4;
          vg.connect(os.detune);
          if (oc[3] !== undefined) { const og = ctx.createGain(); og.gain.value = oc[3]; os.connect(og); og.connect(lp); nodes.push(og); }
          else os.connect(lp);
          srcs.push(os);
        }
        // 弦乐震音（*）：约 13 Hz 的音量调制
        if (o.trem) {
          const tl = ctx.createOscillator(); tl.type = 'triangle'; tl.frequency.value = 12.5 + r() * 1.5;
          const tg = ctx.createGain(); tg.gain.value = 0.45;
          const am = ctx.createGain(); am.gain.value = 0.55;
          into.disconnect(); into.connect(am); am.connect(g);
          tl.connect(tg); tg.connect(am.gain);
          nodes.push(tg, am); srcs.push(tl);
        }
        const A = new Auto(g.gain);
        A.set(0, t);
        if (o.swell) { A.lin(L * 0.35, t + att); A.lin(L * 1.25, end - 0.05); }
        else { A.lin(L * (o.acc ? 1.3 : 1), t + att); if (o.acc) A.lin(L, t + att + 0.25); A.lin(L * (P.sustain || 0.92), end); }
        A.lin(0, end + rel);
        if (P.lpEnv) {
          const LA = new Auto(lp.frequency);
          LA.set(P.lp(f, vel) * 0.5, t); LA.exp(P.lp(f, vel) * (o.swell ? 1.4 : 1), t + att * 1.5 + 0.05);
        }
        const stopT = end + rel + 0.1;
        for (const s of srcs) { s.start(t); s.stop(stopT); }
        tr.track(srcs[1] || srcs[0], nodes);
        for (const s of srcs) if (s !== (srcs[1] || srcs[0])) tr.track(s, null);
      }
    };
  }

  const SAW = 'sawtooth';
  def('strings', { type: 'poly', gain: 1, rev: 0.42, label: '弦乐组', play: poly({
    oscs: [[SAW, -9], [SAW, 0], [SAW, 8]], lp: (f, v) => Math.min(6000, 900 + f * 2.2 + v * 1600), q: 0.5,
    attack: 0.45, release: 0.7, level: 0.075, vib: 7, vibRate: 5.2, lpEnv: true }) });
  def('stab', { type: 'poly', gain: 1, rev: 0.36, label: '弦乐顿弓', play: poly({
    oscs: [[SAW, -8], [SAW, 0], [SAW, 7]], lp: (f, v) => Math.min(7000, 1200 + f * 3 + v * 2500), q: 0.6,
    attack: 0.012, release: 0.16, level: 0.085, vib: 4, vibRate: 5.5, sustain: 0.55, lpEnv: true }) });
  def('lowstr', { type: 'poly', gain: 1, rev: 0.32, label: '低音弦乐', play: poly({
    oscs: [[SAW, -6], [SAW, 5], ['sine', 0, 1, 0.8]], lp: (f, v) => 380 + f * 2.5 + v * 500, q: 0.6,
    attack: 0.12, release: 0.35, level: 0.11, vib: 4, vibRate: 5 }) });
  def('sheng', { type: 'poly', gain: 1, rev: 0.36, label: '笙', play: poly({
    oscs: [[{ name: 'sheng', harm: H.sheng }, -4], [{ name: 'sheng', harm: H.sheng }, 4]], lp: (f, v) => Math.min(7000, f * 5 + 1200 + v * 1500), q: 0.7,
    attack: 0.07, release: 0.3, level: 0.06, vib: 3, vibRate: 5.6, sustain: 0.95 }) });
  def('choir', { type: 'poly', gain: 1, rev: 0.5, label: '合唱', play: poly({
    oscs: [[SAW, -11], [SAW, 0], [SAW, 10]], lp: () => 3600, q: 0.5,
    formants: [[650, 1.0, 80], [1080, 0.55, 90], [2650, 0.28, 120], [2900, 0.2, 130]],
    attack: 0.55, release: 0.9, level: 0.5, vib: 9, vibRate: 4.8 }) });
  def('choirOo', { type: 'poly', gain: 1, rev: 0.5, label: '合唱（u）', play: poly({
    oscs: [[SAW, -11], [SAW, 0], [SAW, 10]], lp: () => 2400, q: 0.5,
    formants: [[380, 1.0, 60], [820, 0.35, 80], [2500, 0.1, 120]],
    attack: 0.6, release: 1.0, level: 0.55, vib: 8, vibRate: 4.6 }) });
  def('horns', { type: 'poly', gain: 1, rev: 0.45, label: '圆号组', play: poly({
    oscs: [[SAW, -7], [SAW, 6]], lp: (f, v) => Math.min(4500, f * (1.6 + 3.4 * v) + 150), q: 0.7,
    attack: 0.14, release: 0.35, level: 0.1, vib: 3, lpEnv: true }) });
  def('drones', { type: 'poly', gain: 1, rev: 0.3, label: '持续低音（风笛 / 管）', play: poly({
    oscs: [[{ name: 'drone', harm: k => Math.pow(k, -0.7) * (k % 2 ? 1 : 0.8) }, -2], [{ name: 'drone', harm: k => Math.pow(k, -0.7) * (k % 2 ? 1 : 0.8) }, 3]],
    lp: (f) => Math.min(5000, f * 9), q: 0.8, attack: 0.4, release: 0.5, level: 0.045, vib: 0, sustain: 1 }) });
  def('kargyraa', { type: 'poly', gain: 1, rev: 0.42, label: '喉音低吟', play: poly({
    oscs: [[SAW, -4], [SAW, 4], [SAW, 0, 0.5, 0.6]], lp: () => 1400, q: 0.5,
    formants: [[420, 1.0, 60], [760, 0.6, 70], [2400, 0.15, 100]],
    attack: 0.7, release: 1.0, level: 0.5, vib: 4, vibRate: 3.2, sustain: 1 }) });
  def('sub', { type: 'poly', gain: 1, rev: 0.08, label: '低频', play: poly({
    oscs: [['sine', 0], ['triangle', 0, 1, 0.3]], lp: () => 400, q: 0.5,
    attack: 0.03, release: 0.15, level: 0.32, vib: 0 }) });

  // ------------------------------------------------------------ 混音校准 --
  // 由 tests/music.html 的试听片段测得（未经压缩的原始电平）：
  // 旋律（连奏）目标 RMS −23 dBFS，垫音 −26，拨弦峰值 −9，鼓峰值 −6，锣 −9。
  const CAL = { aulos: 3.3, ban: 0.44, bangzi: 0.41, bansuri: 0.67, bayan: 0.36, bianzhong: 0.38, bo: 0.41, bodhran: 0.26, bonang: 0.4, buk: 0.45, cello: 0.67, chanter: 3.7, choir: 0.56, choirOo: 0.3, cornu: 0.87, crotala: 0.35, daegeum: 0.84, daf: 0.43, dagu: 0.5, darbuka: 0.39, dayan: 0.5, dizi: 1.16, dombra: 0.44, drones: 3.05, erhu: 0.76, frame: 0.38, gayageum: 0.38, gender: 0.37, gongageng: 0.34, haegeum: 1.02, harp: 0.34, hoof: 0.44, horn: 0.7, horns: 0.84, janggu: 0.39, jing: 0.21, kamancheh: 0.71, kargyraa: 0.73, kempul: 0.39, kendang: 0.39, kenong: 0.38, kkwaeng: 0.43, koto: 0.43, lowstr: 0.61, luo: 0.33, morin: 0.79, muyu: 0.36, ney: 0.67, oud: 0.47, overtone: 0.77, pipa: 0.44, piri: 3.39, pizz: 0.41, qanun: 0.52, qin: 0.38, ruan: 0.43, santur: 0.51, saron: 0.35, shakuhachi: 0.58, shamandrum: 0.37, sheng: 2.01, shinobue: 1.97, sitar: 0.5, strings: 0.85, sub: 0.21, suling: 1.0, suona: 2.88, taiko: 0.41, tamtam: 0.23, tanggu: 0.4, tanpura: 0.48, timpani: 0.62, wardrum: 0.39, whistle: 0.77, xiao: 0.58, xiaoluo: 0.35, yangqin: 0.48, zheng: 0.46, zurna: 3.25 };
  for (const k in CAL) if (MU.INST[k]) MU.INST[k].gain = CAL[k];
})();

;
/* ==== js/music-han.js ==== */
'use strict';
/* ==========================================================================
   背景音乐 · 汉地曲目（全新创作，记谱法见 js/music.js 文件头）
   主导动机「霸业」：5,. 1_ 2 5（上行四度 + 二度 + 四度，附点）——
   在标题曲完整呈示，于一统天下（终曲）以新的主题延续、高潮时由合唱以扩大时值唱出，胜利短曲以号角形式出现，
   战败短曲以羽调式的二胡残句出现，战场曲 B 段与冲锋乐句里也有它的影子。
   ========================================================================== */
(function () {
  const MU = window.SG && window.SG.Music;
  if (!MU) return;

  // ====================================================================
  // 标题「霸王的大陆」 1=D 宫调式 ♩=72 —— 庄严宏大
  // 曲式：引子(4) ‖: A 主题前半·圆号(8) A2 主题后半·二胡(8) B 插部·箫·羽调色彩(8)
  //       C 高潮·全奏(8) T 过渡(2) :‖  约 13 秒 + 113 秒循环
  // ====================================================================
  MU.add('title', {
    title: '霸王的大陆', key: 'D', bpm: 72, meter: 4, scale: '1 2 3 5 6', gain: 1.0,
    voices: {
      hn: { inst: 'horn', oct: 0, pan: -0.15 },
      eh: { inst: 'erhu', oct: 0, pan: 0.12 },
      di: { inst: 'dizi', oct: 1, pan: 0.22, gain: 0.75 },
      xi: { inst: 'xiao', oct: 0, pan: -0.05 },
      zh: { inst: 'zheng', oct: -1, pan: -0.32 },
      bell: { inst: 'bianzhong', oct: 0, pan: 0.3, gain: 0.8 },
      pad: { inst: 'strings', oct: -1 },
      hns: { inst: 'horns', oct: -1, pan: -0.2, gain: 0.8 },
      ch: { inst: 'choir', oct: -1, gain: 0.8 },
      bs: { inst: 'lowstr', oct: -2 },
      tp: { inst: 'timpani', oct: -2, pan: 0.05 },
    },
    kit: {
      D: { inst: 'dagu', art: 0, pan: -0.05 },
      k: { inst: 'dagu', art: 1, pan: 0.15 },
      G: { inst: 'luo', pan: 0.25 },
      T: { inst: 'tamtam', pan: -0.2 },
      C: { inst: 'bo', pan: -0.3 },
    },
    pats: {
      intro: { T: 'X............... ................ ................ ................',
               D: '................ ................ X.......o....... X.....o.o.x.x.XX' },
      gong1: { G: 'x...............', D: 'x...............', k: '........o.......' },
      pulse: { D: 'x...............', k: '........o.......' },
      pfill: { D: 'x.......o...o.o.', k: '....o.......o...' },
      marchG: { G: 'x............... ................',
                D: 'X.....x.x....... X.....x.x...x.x.', k: '....x.......x... ....x.......x..x' },
      march: { D: 'X.....x.x....... X.....x.x...x.x.', k: '....x.......x... ....x.......x..x' },
      buildB: { D: 'o...o...o.o.x.xX', k: '..o...o...o.o...' },
      bigS: { G: 'X............... ................', T: 'x............... ................', C: 'X............... ................',
              D: 'X.......X..x.... X.......X..x.x.x', k: '....x.......x... ....x.......x...' },
      big: { C: 'x............... ................',
             D: 'X.......X..x.... X.......X..x.x.x', k: '....x.......x... ....x.......x...' },
      bigE: { C: 'x............... ................',
              D: 'X.......X..x.... X...x...x.x.rrrr', k: '....x.......x... ....x...........' },
      tail: { T: 'o............... ................' },
    },
    sections: {
      intro: {
        bell: `!mp 5,:2 1:2 | 2:2 5:2 | 0:4 | 0:4 |`,
        pad: `!pp !< 1+5+2':4 | 1+5+2':4 !mf | 1+4+6:4 | 5,+2+5:4 |`,
        bs: `!p 1:4 | 1:4 | 4,:4 | 5,:4 |`,
        tp: `!p 1:4 | 0:4 | 0:2 !< 5* 5* | 5:4* !f |`,
        zh: `0:4 | 0 0 0 5'@@ | 6 5 3 2 | 5,_ 1_ 2_ 3_ 5_ 6_ 1'_ 2'_ |`,
        dr: 'intro',
      },
      A: {
        hn: `!mp 5,. 1_ 2 5 | 3. 2_ 1 6, | 1 - 2 3 | 2:3 ; 0 |
             5,. 1_ 2 5 | 6. 5_ 3 5 | 2. 3_ 2 6, | 1:3 0 |`,
        pad: `!p 1+5+3':4 | 6,+3+1':4 | 1+4+6:4 | 5,+2+5:4 |
              1+5+3':4 | 1+4+6:4 | 5,+2+5:4 | 1+5+3':4 |`,
        bs: `!mp 1:4 | 6,:4 | 4,:4 | 5,:4 | 1:4 | 4,:4 | 5,:4 | 1:4 |`,
        zh: `!mp 1_ 5_ 1'_ 3'_ 5':2 | 6,_ 3_ 6_ 1'_ 3':2 | 2_ 6_ 2'_ 3'_ 6':2 | 5,_ 2_ 5_ 6_ 2':2 |
             1_ 5_ 1'_ 3'_ 5':2 | 2_ 6_ 2'_ 3'_ 6':2 | 5,_ 2_ 5_ 6_ 2':2 | 1_ 5_ 1'_ 3'_ 5'@ 1'' |`,
        tp: `!p 1:4 | 0:4 | 0:4 | 5:4 | 1:4 | 0:4 | 5:4 | 1:2 5_ 5_ 5 |`,
        bell: `0:4 | 0:4 | 0:4 | 0 0 2' 5 | 0:4 | 0:4 | 0:4 | 0:4 |`,
        dr: 'gong1 pulse*6 pfill',
      },
      A2: {
        // 后四小节高八度（二胡最低音为空弦 D4，不再写到 A3）
        eh: `!mf 3 5 6 1'/ | 2'.~ 3'_ 2' 1' | 6 1' 5. 3_ | 2~ - - 0 |
             5. 1'_ 2' 5' | 6' 5' 3' 2'_ 3'_ | 5 6 2' 3'_ 2'_ | 1'~ - - 0 |`,
        hn: `!mp 1:3 6,:1 | 5,:2 6,:2 | 6,:2 1:2 | 5,:3 0 |
             1:2 3:2 | 2:2 6,:2 | 5,:2 6,:2 | 1:3 0 |`,
        di: `0:4 | 0:4 | 0:4 | 0 0 !mp 3_ 5_ 6_ 5_ | 0:4 | 0:4 | 0:4 | 0 0 3_ 2_ 1_ 6,_ |`,
        pad: `!mp 6,+3+1':4 | 1+4+6:4 | 6,+3+1':4 | 5,+2+5:4 |
              1+5+3':4 | 1+4+6:4 | 5,+2+5:4 | 1+5+3':4 |`,
        bs: `!mf 6,:4 | 4,:4 | 6,:2 3,:2 | 5,:4 | 1:4 | 4,:4 | 5,:4 | 1:4 |`,
        zh: `!mp 6,_ 3_ 6_ 1'_ 3'_ 1'_ 6_ 3_ | 2_ 6_ 2'_ 3'_ 6'_ 3'_ 2'_ 6_ | 6,_ 3_ 6_ 1'_ 3'_ 1'_ 6_ 3_ | 5,_ 2_ 5_ 6_ 2':2 |
             1_ 5_ 1'_ 3'_ 5'_ 3'_ 1'_ 5_ | 2_ 6_ 2'_ 3'_ 6'_ 3'_ 2'_ 6_ | 5,_ 2_ 5_ 6_ 2'_ 6_ 5_ 2_ | 1_ 5_ 1'_ 2'_ 3':2 |`,
        tp: `!mp 0:4 | 0:4 | 0:4 | 5:4 | 1:4 | 0:4 | 5 0 5_ 5_ 5 | 1:4 |`,
        dr: 'marchG march*3',
      },
      B: {
        xi: `!mp 6, - - 1 | 2. 3_ 2 1 | 6, 5, 6, 1 | 3/~ - - - ; |
             5 - 3 2_ 3_ | 5 6^ 3 - | 2 1 6, 1_ 2_ | 6,~ - - - |`,
        pad: `!p 6,+3+6:4 | 2+6+2':4 | 1+4+6:4 | 1+5+3':4 |
              1+4+6:4 | 1+5+3':4 | 2+6+2':4 | 5,+2+6:4 |`,
        bs: `!p 6,:4 | 2:4 | 4,:4 | 1:4 | 4,:4 | 1:4 | 2:4 | 5,:4 |`,
        zh: `!p 6,:2 3 6 | 2:2 6 2' | 1:2 4 6 | 1 5 3':2 |
             2:2 6 2' | 1:2 5 3' | 2 6 2' 3' | !mp !< 5:2* 6:2* !mf |`,
        bell: `!p 6,:4 | 0:4 | 0:4 | 0:4 | 5,:4 | 0:4 | 0:4 | 0:4 |`,
        tp: `0:4 | 0:4 | 0:4 | 0:4 | 0:4 | 0:4 | 0:4 | !p !< 5* 5* 5* 5* !f |`,
        oct: { xi: 1 },                // 箫在 B4–F#5（实际箫最低约 D4）
        dr: '_*7 buildB',
      },
      C: {
        eh: `!f 5,. 1_ 2 5 | 3.~ 2_ 1 6, | 1 - 2 3 | 2~ - - 0 |
             5,. 1_ 2 5 | 6 5 3 2_ 3_ | 5, 6, 2 3_ 2_ | 1~ - - 0 |`,
        di: `!mf 5,. 1_ 2 5 | 3. 2_ 1 6, | 1 - 2 3 | 2 - - 0 |
             5,. 1_ 2 5 | 6 5 3 2_ 3_ | 5, 6, 2 3_ 2_ | 1 - - 0 |`,
        hn: `!f 5,. 1_ 2 5 | 3. 2_ 1 6, | 1 - 2 3 | 2:3 0 |
             5,. 1_ 2 5 | 6 5 3 2_ 3_ | 5, 6, 2 3_ 2_ | 1:3 0 |`,
        pad: `!f 1+5+3':4 | 6,+3+1':4 | 1+4+6:4 | 5,+2+5:4 |
              1+5+3':4 | 1+4+6:4 | 5,+2+5:4 | 1+5+3':4 |`,
        hns: `!mf 1+5:4 | 6,+3:4 | 4,+1:4 | 5,+2:4 | 1+5:4 | 4,+1:4 | 5,+2:4 | 1+5:4 |`,
        ch: `!mf 5,+1+5:4 | 6,+3+6:4 | 6,+4+6:4 | 5,+2+5:4 | 5,+1+5:4 | 6,+4+6:4 | 5,+2+5:4 | 5,+1+5:4 |`,
        bs: `!f 1:4 | 6,:4 | 4,:4 | 5,:4 | 1:4 | 4,:4 | 5,:4 | 1:4 |`,
        zh: `!f 1'@@:2 0:2 | 6,_ 3_ 6_ 1'_ 3'_ 1'_ 6_ 3_ | 2_ 6_ 2'_ 3'_ 6'_ 3'_ 2'_ 6_ | 5,_ 2_ 5_ 6_ 2'@:2 |
             1'@@:2 0:2 | 2_ 6_ 2'_ 3'_ 6'_ 3'_ 2'_ 6_ | 5,_ 2_ 5_ 6_ 2'_ 6_ 5_ 2_ | 1:4* |`,
        tp: `!f 1:4 | 0:4 | 0:4 | 5:2 5_ 5_ 5 | 1:4 | 0:4 | 5_ 5_ 5 5_ 5_ 5 | 1:4 |`,
        oct: { eh: 1 },
        dr: 'bigS big big bigE',
      },
      T: {
        pad: `!mf !> 1+5+2':4 | 1+5+2':4 !pp |`,
        bell: `!mp 5:2 1':2 | 2':2 5:2 |`,
        zh: `!mp 5'_ 3'_ 2'_ 1'_ 6_ 5_ 3_ 2_ | 1:4 |`,
        bs: `!mp 1:4 | 1:4 |`,
        dr: 'tail',
      },
    },
    form: ['intro', 'A', 'A2', 'B', 'C', 'T'],
    loopFrom: 'A',
  });

  // ====================================================================
  // 战略地图「山河」 1=G 徵调式（主音 D） ♩=76 —— 沉思从容
  // 曲式：引子·古筝(4) ‖: A 箫(8) A' 二胡·变奏(8) B 古筝 + 琵琶·中阮(8) A'' 笛子·全奏(8) 尾句(4) :‖
  // ====================================================================
  const Z_D = `5,_ 2_ 5_ 6_ 2':2`, Z_G = `1_ 5_ 1'_ 2'_ 3':2`, Z_Em = `6,_ 3_ 6_ 1'_ 3':2`,
    Z_C = `4,_ 1_ 3_ 5_ 6:2`, Z_Am = `2,_ 6,_ 2_ 3_ 6:2`;
  const ZZ_D = `5,_ 2_ 5_ 6_ 2'_ 6_ 5_ 2_`, ZZ_G = `1_ 5_ 1'_ 2'_ 3'_ 2'_ 1'_ 5_`, ZZ_Em = `6,_ 3_ 6_ 1'_ 3'_ 1'_ 6_ 3_`,
    ZZ_C = `4,_ 1_ 3_ 5_ 6_ 5_ 3_ 1_`, ZZ_Am = `2,_ 6,_ 2_ 3_ 6_ 3_ 2_ 6,_`;
  const P_D = `5,+2+5:4`, P_G = `1+3+5:4`, P_Em = `6,+3+6:4`, P_C = `4,+6,+3:4`, P_Am = `2+4+6:4`;
  MU.add('map', {
    title: '山河', key: 'G', bpm: 76, meter: 4, scale: '1 2 3 5 6', gain: 1.1,
    voices: {
      xi: { inst: 'xiao', oct: 0, pan: -0.05 },
      eh: { inst: 'erhu', oct: 0, pan: 0.1 },
      di: { inst: 'dizi', oct: 1, pan: 0.18, gain: 0.8 },
      zh: { inst: 'zheng', oct: 0, pan: -0.1 },
      za: { inst: 'zheng', oct: -1, pan: -0.35, gain: 0.85 },
      pp: { inst: 'pipa', oct: -1, pan: 0.35 },
      ru: { inst: 'ruan', oct: -1, pan: 0.25, gain: 0.8 },
      pad: { inst: 'strings', oct: -1, gain: 0.85 },
      bs: { inst: 'lowstr', oct: -2, gain: 0.8 },
      pz: { inst: 'pizz', oct: -2 },
      bell: { inst: 'bianzhong', oct: 0, pan: 0.3, gain: 0.7 },
    },
    kit: {
      m: { inst: 'muyu', pan: 0.25 },
      b: { inst: 'ban', pan: -0.3 },
      D: { inst: 'dagu', art: 0 },
    },
    pats: {
      tick2: { m: '........o....... ........o...o...' },
      b1: { b: 'o...............', m: '........o.......' },
      b1e: { b: 'o...............', m: '........o...o.o.' },
      full: { D: 'o...............', b: '........o.......', m: '............o...' },
    },
    sections: {
      intro: {
        za: `!mp ${ZZ_D} | 3'_ 2'_ 1'_ 6_ 5_ 2_ 1_ 6,_ | ${ZZ_D} | 6' - 5'@ - |`,
        pad: `!pp ${P_D} | ${P_D} | ${P_C} | ${P_D} |`,
        bs: `!pp 5,:4 | 5,:4 | 4,:4 | 5,:4 |`,
      },
      A: {
        // 第 4 小节不再落在“长音 + 休止”：2_ 3_ 连入下一句的 3（鱼咬尾）
        xi: `!mp 5,. 6,_ 1 2 | 3~ - 2. 1_ | 6, 1 2 3_ 2_ | 1:3 2_ 3_ |
             3. 5_ 6^ 5 | 3 2 1 2 | 3 5 2. 1_ | 5,~:3 0 |`,
        za: `!p ${Z_D} | ${Z_G} | ${Z_Em} | 3'_ 2'_ 1'_ 6_ 5_ 3_ 2_ 1_ |
             ${Z_G} | ${Z_C} | ${Z_Am} | 2'_ 1'_ 6_ 5_ 6_ 5_ 2_ 5,_ |`,
        pad: `!p ${P_D} | ${P_G} | ${P_Em} | ${P_G} | ${P_G} | ${P_C} | ${P_Am} | ${P_D} |`,
        bs: `!p 5,:4 | 1:4 | 6,:4 | 1:4 | 1:4 | 4,:4 | 2,:4 | 5,:4 |`,
        bell: `0:4 | 0:4 | 0:4 | 0 0 0 !p 5 | 0:4 | 0:4 | 0:4 | 0 0 2 5, |`,
      },
      A2: {
        eh: `!mp 5,. 6,_ 1 2 | 3~ - 2. 1_ | 6, 1 2 3_ 5_ | 2~ - - 2_ 3_ |
             3. 5_ 6 1'/ | 6 5 3 2 | 3 5 2. 1_ | 5,~ - - 0 |`,
        za: `!p ${ZZ_D} | ${ZZ_G} | ${ZZ_Em} | ${ZZ_D} | ${ZZ_G} | ${ZZ_C} | ${ZZ_Am} | ${Z_D} |`,
        pad: `!p ${P_D} | ${P_G} | ${P_Em} | ${P_D} | ${P_G} | ${P_C} | ${P_Am} | ${P_D} |`,
        pz: `!mp 5,:2 2,:2 | 1:2 5,:2 | 6,:2 3,:2 | 5,:2 2,:2 | 1:2 5,:2 | 4,:2 1:2 | 2,:2 6,:2 | 5,:2 5,:2 |`,
        dr: 'tick2*4',
      },
      // B 为 10 小节：8 小节古筝旋律之后，琵琶用两小节回声收住（打破处处 4+4 的方整句法）
      B: {
        zh: `!mf 1' 2' 3' 2'_ 1'_ | 6 5 6 - | 5 6 1' 2'_ 3'_ | 2':4* |
             3' 5' 3' 2'_ 1'_ | 6 1' 2' 1'_ 6_ | 5 3 5 6_ 1'_ | 5:4* | 0:4 | 0:4 |`,
        pp: `0:4 | 0:4 | 0:4 | !mp 0 3_ 2_ 1 6, | 0:4 | 0:4 | 0:4 | 0 5,_ 6,_ 1 2 |
             !mf 3. 2_ 1 6,_ 1_ | !mp 5,:3 0 |`,
        ru: `!mp 1+5:2 3+1':2 | 6,+3:2 1+6:2 | 1+5:2 3+1':2 | 5,+2:2 6,+5:2 |
             6,+3:2 1+5:2 | 4,+1:2 6,+3:2 | 1+5:2 3+1':2 | 5,+2:4 | 6,+3:2 1+5:2 | 5,+2:4 |`,
        pad: `!p ${P_G} | ${P_Em} | ${P_G} | ${P_D} | ${P_Em} | ${P_C} | ${P_G} | ${P_D} | ${P_Em} | ${P_D} |`,
        pz: `!mp 1 5, 1 5, | 6, 3, 6, 3, | 1 5, 1 3, | 5, 2, 5, 2, | 6, 3, 6, 3, | 4, 1 4, 1 | 1 5, 1 3, | 5, - - - | 6, 3, 6, 3, | 5, - - - |`,
        dr: 'b1*7 b1e b1 b1e',
      },
      A3: {
        di: `!mf 5,. 6,_ 1 2 | 3^ - 2. 1_ | 6, 1 2 3_ 2_ | 1:3 0 |
             3.* 5_ 6 5 | 3 2 1 2 | 3 5 2. 1_ | 5,~:3 0 |`,
        eh: `!mp 1:4 | 5,:2 6,:2 | 1:2 6,:2 | 5,:3 0 | 1:2 3:2 | 1:2 6,:2 | 5,:2 6,:2 | 5,:3 0 |`,
        za: `!mp ${ZZ_D} | ${ZZ_G} | ${ZZ_Em} | ${ZZ_G} | ${ZZ_G} | ${ZZ_C} | ${ZZ_Am} | ${ZZ_D} |`,
        pad: `!mp ${P_D} | ${P_G} | ${P_Em} | ${P_G} | ${P_G} | ${P_C} | ${P_Am} | ${P_D} |`,
        bs: `!mp 5,:4 | 1:4 | 6,:4 | 1:4 | 1:4 | 4,:4 | 2,:4 | 5,:4 |`,
        pz: `!mp 5,:2 2,:2 | 1:2 5,:2 | 6,:2 3,:2 | 1:2 5,:2 | 1:2 5,:2 | 4,:2 1:2 | 2,:2 6,:2 | 5,:2 5,:2 |`,
        dr: 'full*8',
      },
      coda: {
        bell: `!mp 3:2 5:2 | 2:3 1 | 6,:4 | 5,:4 |`,
        za: `!p ${Z_C} | ${Z_Am} | ${Z_Em} | ${Z_D} |`,
        pad: `!p !> ${P_C} | ${P_Am} | ${P_Em} | ${P_D} !pp |`,
        bs: `!p 4,:4 | 2,:4 | 6,:4 | 5,:4 |`,
      },
    },
    form: ['intro', 'A', 'A2', 'B', 'A3', 'coda'],
    loopFrom: 'A',
  });

  // ====================================================================
  // 战场「出阵」 1=C 羽调式（主音 A） ♩=138 —— 进攻
  // 曲式：引子(4) ‖: A 二胡主题前半(8) A2 唢呐主题后半(8) B 展开·圆号奏霸业动机(8) C 高潮全奏(8) 鼓段(4) :‖
  // 和声：羽调式五声旋律 + 现代史诗式进行 Am–F–G–Am；低音弦乐顿弓八分音符固定音型
  // ====================================================================
  const O_Am = `6,_ 6,_ 6_ 6,_ 5_ 6,_ 3_ 6,_`, O_Em = `3,_ 3,_ 3_ 3,_ 2_ 3,_ 6,_ 3,_`, O_C = `1_ 1_ 1'_ 1_ 6_ 1_ 5_ 1_`,
    O_F = `4,_ 4,_ 4_ 4,_ 3_ 4,_ 1_ 4,_`, O_G = `5,_ 5,_ 5_ 5,_ 4_ 5,_ 2_ 5,_`;
  const S = c => `${c}:2 ${c}_ ${c}_ 0`;        // 铜管顿音节奏：二拍 + 两个八分
  // G 和弦用五声式挂留配置 G–C–D（旋律在第三拍常落 C，不再与 B 构成小九度）
  const B_Am = `6+1'+3':4`, B_Em = `3+5+7:4`, B_C = `1+5+3':4`, B_F = `4+6+1':4`, B_G = `5+1'+2':4`, B_Es = `3+6+7:4`;
  const H_Am = '6,+1+3', H_Em = '3,+5,+7,', H_C = '1+3+5', H_F = '4,+6,+1', H_G = '5,+1+2';
  const BATTLE_THEME_A = `6, - 1 2 | 3. 5_ 3 2 | 1 2 3 5 | 6~ - - 0 |
             6 5 3 5 | 6 1' 6 5 | 3 2 1 2 | 3~ - - 0 |`;
  const BATTLE_THEME_B = `5. 6_ 1'/ 6 | 5 3 2^ 3 | 5. 6_ 1' 2' | 3'~ - - 0 |
             2' 1' 6 5 | 6 1' 5 3 | 2 3 5 3_ 2_ | 6,~ - - 0 |`;
  MU.add('battle', {
    title: '出阵', key: 'C', bpm: 138, meter: 4, scale: '6, 1 2 3 5', gain: 0.95, lowShelf: -3,
    voices: {
      su: { inst: 'suona', oct: 0, pan: 0.1 },
      eh: { inst: 'erhu', oct: 0, pan: -0.12 },
      hn: { inst: 'horn', oct: 0, pan: -0.2 },
      pp: { inst: 'pipa', oct: 0, pan: 0.32 },
      hns: { inst: 'horns', oct: -1, pan: -0.25, gain: 0.9 },
      ch: { inst: 'choir', oct: -1, gain: 0.75 },
      chO: { inst: 'choirOo', oct: -1, gain: 0.7 },
      pad: { inst: 'strings', oct: -1, gain: 0.8 },
      os: { inst: 'stab', oct: -1, pan: 0.05 },
      pz: { inst: 'pizz', oct: -1, pan: -0.05, gain: 0.7 },
      tp: { inst: 'timpani', oct: -2, pan: 0.05 },
    },
    kit: {
      D: { inst: 'dagu', art: 0, pan: -0.05 },
      k: { inst: 'dagu', art: 1, pan: 0.2 },
      t: { inst: 'tanggu', art: 0, pan: 0.18 },
      C: { inst: 'bo', pan: -0.3 },
      G: { inst: 'luo', pan: 0.25 },
      x: { inst: 'xiaoluo', pan: 0.35 },
    },
    pats: {
      i1: { G: 'X............... ................', D: 'X.......X....... X.......X...x.x.', k: '....x.......x... ....x.......x...' },
      i2: { D: 'X..x..x.X..x..x. X..x..x.XxxxXXXX', k: '....x.......x... ....x...........', t: '................ ........x.x.xxxx' },
      crash: { C: 'X...............', G: 'x...............', D: 'X..x..x.X..x..x.', k: '....x.......x...' },
      drive: { D: 'X..x..x.X..x..x.', k: '....x.......x...' },
      half: { D: 'x.......o.......', k: '........o.......' },
      half2: { D: 'x.......o...o.o.', k: '........o...o...', t: '............o.oo' },
      drive2: { D: 'X..x..x.X..x..x.', k: '....x.......x...', t: '..........x.x.xx' },
      heavy: { D: 'X..x..x.X..x.xx.', k: '....x.......x...', t: '..x...x...x.x.xx', x: '....o.......o...' },
      heavyC: { C: 'X...............', D: 'X..x..x.X..x.xx.', k: '....x.......x...', t: '..x...x...x.x.xx' },
      roll: { D: 'X..x..x.X.x.rrrr', t: '........x.x.xxxx', C: '...............x' },
      brk1: { D: 'X.x.X.x.X.xxX.X.', t: 'x.x.x.x.xxxx.x.x', k: '....x.......x...' },
      brk2: { D: 'X.x.X.x.XxxxXXXX', t: 'x.x.x.x.xxxxxxxx', C: '...............X' },
    },
    sections: {
      intro: {
        os: `!mf ${O_Am} | ${O_Am} | !< ${O_Am} | ${O_Am} !f |`,
        pz: `!mf ${O_Am} | ${O_Am} | ${O_Am} | ${O_Am} |`,
        tp: `!mf 6:4 | 0:4 | 6:4 | !< 6* 6* 3* 3* !f |`,
        pp: `0:4 | 0:4 | !mp !< 6,* 1* 2* 3* | 5* 6* 1'* 2'* !f |`,
        dr: 'i1 i2',
      },
      A: {
        eh: `!mf ${BATTLE_THEME_A}`,
        pad: `!mp ${B_Am} | ${B_Em} | ${B_C} | ${B_Am} | ${B_Am} | ${B_F} | ${B_G} | ${B_Es} |`,
        os: `!mf ${O_Am} | ${O_Em} | ${O_C} | ${O_Am} | ${O_Am} | ${O_F} | ${O_G} | ${O_Em} |`,
        tp: `!mf 6:4 | 3:4 | 0:4 | 6:2 6_ 6_ 6 | 6:4 | 0:4 | 0:4 | 3_ 3_ 3 3 3 |`,
        oct: { eh: 1 },                // 二胡在 A4–C6（实际二胡最低为空弦 D4）
        dr: 'crash drive*6 drive2',
      },
      A2: {
        su: `!f ${BATTLE_THEME_B}`,
        eh: `!mf ${BATTLE_THEME_B}`,
        hns: `!mf ${S(H_C)} | ${S(H_Em)} | ${S(H_G)} | ${S(H_Am)} | ${S(H_F)} | ${S(H_Am)} | ${S(H_G)} | ${H_Am}:2 ${H_Am}:2 |`,
        pp: `0:4 | 0:4 | 0:4 | !mf 6+3':4* | 0:4 | 0:4 | 0:4 | 6,+3:4* |`,
        pad: `!mf ${B_C} | ${B_Em} | ${B_G} | ${B_Am} | ${B_F} | ${B_Am} | ${B_G} | ${B_Am} |`,
        os: `!f ${O_C} | ${O_Em} | ${O_G} | ${O_Am} | ${O_F} | ${O_Am} | ${O_G} | ${O_Am} |`,
        pz: `!mf ${O_C} | ${O_Em} | ${O_G} | ${O_Am} | ${O_F} | ${O_Am} | ${O_G} | ${O_Am} |`,
        tp: `!f 3:4 | 3:4 | 0:4 | 6 6 6 6 | 0:4 | 6:4 | 0:4 | 6_ 6_ 6 3 6 |`,
        oct: { eh: 1 },                // 二胡高唢呐一个八度
        dr: 'heavyC heavy*6 roll',
      },
      // B：前四小节撤掉顿弓固定音型、鼓只留半速，圆号与弦乐在空出来的空间里奏霸业动机；
      // 后四小节顿弓渐强回归——整个循环里唯一的“呼吸”，与 C 段全奏形成力度对比
      B: {
        hn: `!mf 6,. 2_ 3 6 | 5. 3_ 2 1 | 2. 3_ 5 3 | 6,~ - - 0 |
             !f 6,. 2_ 3 6 | 1'. 6_ 5 3 | 5 6 1' 2' | 3'~ - - 0 |`,
        pp: `0:4 | 0:4 | 0:4 | !mp 6_ 5_ 3_ 2_ 1_ 2_ 3_ 5_ | 0:4 | 0:4 | 0:4 | !mf 0:2 3__ 5__ 6__ 1'__ 2'__ 3'__ 5'__ 6'__ |`,
        pad: `!p ${B_Am} | ${B_F} | ${B_G} | ${B_Am} | !mp !< ${B_Am} | ${B_F} | ${B_G} | ${B_Es} !f |`,
        chO: `0:4 | 0:4 | 0:4 | 0:4 | !mp !< 3+6+1':4 | 4+6+1':4 | 5+1'+2':4 | 3+6+7:4 !f |`,
        os: `0:4 | 0:4 | 0:4 | 0:4 | !mp !< ${O_Am} | ${O_F} | ${O_G} | ${O_Em} !f |`,
        tp: `!mp 6:4 | 0:4 | 0:4 | 6:4 | 6:4 | 0:4 | 0:4 | !< 3* 3* 3* 3* !ff |`,
        dr: 'half*3 half2 drive2*3 roll',
      },
      C: {
        su: `!ff ${BATTLE_THEME_A.replace(`6 5 3 5 | 6 1' 6 5 | 3 2 1 2 | 3~ - - 0 |`, `2' 1' 6 5 | 6 1' 5 3 | 2 3 5 3_ 2_ | 6,~ - - 0 |`)}`,
        eh: `!f ${BATTLE_THEME_A.replace(`6 5 3 5 | 6 1' 6 5 | 3 2 1 2 | 3~ - - 0 |`, `2' 1' 6 5 | 6 1' 5 3 | 2 3 5 3_ 2_ | 6,~ - - 0 |`)}`,
        oct: { eh: 1 },
        hns: `!f ${S(H_Am)} | ${S(H_Em)} | ${S(H_C)} | ${S(H_Am)} | ${S(H_F)} | ${S(H_Am)} | ${S(H_G)} | ${H_Am}:4 |`,
        ch: `!mf ${B_Am} | ${B_Em} | ${B_C} | ${B_Am} | ${B_F} | ${B_Am} | ${B_G} | ${B_Am} |`,
        pad: `!f ${B_Am} | ${B_Em} | ${B_C} | ${B_Am} | ${B_F} | ${B_Am} | ${B_G} | ${B_Am} |`,
        os: `!f ${O_Am} | ${O_Em} | ${O_C} | ${O_Am} | ${O_F} | ${O_Am} | ${O_G} | ${O_Am} |`,
        pz: `!f ${O_Am} | ${O_Em} | ${O_C} | ${O_Am} | ${O_F} | ${O_Am} | ${O_G} | ${O_Am} |`,
        tp: `!f 6:4 | 3:4 | 0:4 | 6 6 6 6 | 0:4 | 6:4 | 0:4 | 6:4 |`,
        dr: 'heavyC heavy heavyC heavy heavyC heavy heavyC roll',
      },
      brk: {
        os: `0:4 | 0:4 | !mf ${O_Am} | ${O_Am} |`,
        hn: `0:4 | 0:4 | !f 6,. 2_ 3 6 | 6:3 0 |`,
        tp: `!f 6:4 | 3:4 | 6:4 | !< 6* 6* 6* 6* !f |`,
        dr: 'brk1 brk2 drive drive2',
      },
    },
    form: ['intro', 'A', 'A2', 'B', 'C', 'brk'],
    loopFrom: 'A',
  });

  // ====================================================================
  // 守城「孤城」 1=Bb 羽调式（主音 G） ♩=104 —— 紧张
  // 曲式：引子·心跳(2) ‖: A 二胡低吟(8) B 琵琶固定音型·笛子呼号(8) C 唢呐告急·全奏(8) D 回落(4) :‖
  // ====================================================================
  const PO1 = `6,_ 6,_ 1_ 6,_ 7,_ 6,_ 5,_ 6,_`, PO4 = `2_ 2_ 4_ 2_ 3_ 2_ 1_ 2_`, PO3 = `4,_ 4,_ 6,_ 4,_ 5,_ 4,_ 3,_ 4,_`;
  MU.add('battle-defend', {
    title: '孤城', key: 'Bb', bpm: 104, meter: 4, scale: '6, 1 2 3 5', gain: 1.0,
    voices: {
      eh: { inst: 'erhu', oct: 0, pan: -0.08 },
      di: { inst: 'dizi', oct: 1, pan: 0.25, gain: 0.75 },
      su: { inst: 'suona', oct: 0, pan: 0.12 },
      pp: { inst: 'pipa', oct: -1, pan: 0.3 },
      pad: { inst: 'strings', oct: -1, gain: 0.85 },
      ls: { inst: 'lowstr', oct: -2 },
      hns: { inst: 'horns', oct: -1, pan: -0.25, gain: 0.85 },
      stb: { inst: 'stab', oct: -1, gain: 0.8 },
      tp: { inst: 'timpani', oct: -2 },
    },
    kit: {
      D: { inst: 'dagu', art: 0 },
      k: { inst: 'dagu', art: 1, pan: 0.2 },
      t: { inst: 'tanggu', art: 0, pan: 0.2 },
      z: { inst: 'bangzi', pan: 0.3 },
      G: { inst: 'luo', pan: 0.25 },
      T: { inst: 'tamtam', pan: -0.2 },
      C: { inst: 'bo', pan: -0.3 },
    },
    pats: {
      hb: { D: 'X..o....X..o....' },
      hbT: { T: 'o...............', D: 'X..o....X..o....' },
      hbz: { D: 'X..o....X..o....', z: 'o...o...o...o...' },
      hbze: { D: 'X..o....X..o.o.o', z: 'o...o...o...o...' },
      drv: { D: 'X..o..x.X..o..x.', k: '....x.......x...', z: 'o.o.o.o.o.o.o.o.' },
      drvG: { G: 'x...............', D: 'X..o..x.X..o..x.', k: '....x.......x...', z: 'o.o.o.o.o.o.o.o.' },
      drvE: { D: 'X..o..x.X..ox.xx', k: '....x...........', t: '........x.x.xxxx', z: 'o.o.o.o.o.o.o.o.' },
      alarm: { C: 'X...............', G: 'X...............', D: 'X..x..x.X..x.xx.', t: '..x...x...x.x.xx', k: '....x.......x...' },
      alarm2: { D: 'X..x..x.X..x.xx.', t: '..x...x...x.x.xx', k: '....x.......x...' },
      alarmE: { D: 'X..x..x.X.x.rrrr', t: '..x...x.x.x.xxxx', C: '...............x' },
    },
    sections: {
      intro: {
        ls: `!p 6,:4* | 6,:4* |`,
        pad: `!pp 6,+3+6:4* | 6,+3+6:4* |`,
        dr: 'hbT hb',
      },
      A: {
        eh: `!mp 6, - - 7, | 1 - 7, 6, | 3, - 5, 6, | 7,~ - - 0 |
             6, - 1 2 | 3 - 2 1 | 7, 6, 5, 3, | 6,~ - - 0 |`,
        pad: `!p 6,+1+3:4* | 6,+1+3:4* | 4,+6,+1:4* | 3,+6,+7,:4* | 6,+1+3:4* | 2+4+6:4* | 4,+6,+1:2* 3,+6,+7,:2* | 6,+1+3:4* |`,
        ls: `!mp 6,:4 | 6,:4 | 4,:4 | 3,:4 | 6,:4 | 2,:4 | 4,:2 3,:2 | 6,:4 |`,
        dr: 'hbz*7 hbze',
      },
      B: {
        pp: `!mf ${PO1} | ${PO1} | ${PO1} | ${PO1} | ${PO4} | ${PO4} | ${PO3} | ${PO1} |`,
        di: `0:4 | !mf 0 0 6, 1 | 7,:2 0:2 | 0 0 3, 5, | 6,:2 0:2 | 0 0 2 4 | 3:2 2_ 1_ 7, | 6,:2 0:2 |`,
        eh: `!mp 6,:4 | 1:4 | 7,:4 | 6,:4 | 2:4 | 4:4 | 3:2 7,:2 | 6,:4 |`,
        pad: `!mp 6,+1+3:4* | 6,+1+3:4* | 6,+1+3:4* | 3,+6,+7,:4* | 2+4+6:4* | 2+4+6:4* | 4,+6,+1:2* 3,+6,+7,:2* | 6,+1+3:4* |`,
        ls: `!mf 6,:4 | 6,:4 | 6,:4 | 3,:4 | 2,:4 | 2,:4 | 4,:2 3,:2 | 6,:4 |`,
        tp: `6:4 | 0:4 | 6:4 | 0:4 | 0:4 | 0:4 | 0:2 3 3 | 6:4 |`,
        dr: 'drvG drv*6 drvE',
      },
      C: {
        su: `!f 6, 6, 6, - | 5,. 6,_ 3, - | 6, 1 2 3 | 2~ - - 0 |
             3 5 3 2 | 1 2 6, 5, | 6, 1 2. 1_ | 6,~ - - 0 |`,
        eh: `!mf 6,:4 | 5,:2 3,:2 | 6,:2 2:2 | 2:3 0 | 3:4 | 1:2 6,:2 | 6,:2 2:2 | 6,:3 0 |`,
        hns: `!f 6,+1+3:2 6,+1+3_ 6,+1+3_ 0 | 4,+6,+1:2 4,+6,+1_ 4,+6,+1_ 0 | 6,+1+3:2 6,+1+3_ 6,+1+3_ 0 | 3,+5,+7,:4 |
              4,+6,+1:2 4,+6,+1_ 4,+6,+1_ 0 | 2+4+6:2 2+4+6_ 2+4+6_ 0 | 3,+5,+7,:2 3,+5,+7,_ 3,+5,+7,_ 0 | 6,+1+3:4 |`,
        stb: `!f ${PO1} | ${PO3} | ${PO1} | ${PO1} | ${PO3} | ${PO4} | ${PO1} | ${PO1} |`,
        pad: `!f 6,+1+3:4* | 4,+6,+1:4* | 6,+1+3:4* | 3,+5,+7,:4* | 4,+6,+1:4* | 2+4+6:4* | 3,+5,+7,:4* | 6,+1+3:4* |`,
        ls: `!f 6,:4 | 4,:4 | 6,:4 | 3,:4 | 4,:4 | 2,:4 | 3,:4 | 6,:4 |`,
        tp: `!f 6:4 | 0:4 | 6 6 6 6 | 3:4 | 0:4 | 0:4 | 3 3 3 3 | 6:4 |`,
        dr: 'alarm alarm2*6 alarmE',
      },
      D: {
        eh: `!mp 6, - 7, 1 | 7,~ - - 0 | 3, - 5, 7, | 6,~ - - 0 |`,
        pad: `!mp !> 6,+3+6:4* | 3,+6,+7,:4* | 6,+3+6:4* | 6,+3+6:4* !pp |`,
        ls: `!mp 6,:4* | 3,:4* | 6,:4* | 6,:4* |`,
        dr: 'hbT hb*3',
      },
    },
    form: ['intro', 'A', 'B', 'C', 'D'],
    loopFrom: 'A',
  });

  // ====================================================================
  // 单挑「龙争虎斗」 1=D 商调式（主音 E） ♩=168 —— 激烈快速
  // 曲式：锣鼓开场(2) ‖: A 二胡主题(8) B 唢呐与琵琶对答(8) A2 主题·唢呐 + 二胡八度(8) C 鼓段与琵琶快板(8) :‖
  // ====================================================================
  const DUEL_THEME = `2_ 3_ 5 2_ 3_ 5 | 6 5_ 3_ 2 - | 2_ 3_ 5 2_ 3_ 6 | 1' 6_ 5_ 6 - |
             1'_ 2'_ 3' 2'_ 1'_ 6 | 5_ 6_ 1' 6 5 | 3_ 5_ 6_ 5_ 3_ 2_ 1_ 3_ | 2:3 0 |`;
  const DO_E = `2,_ 2,_ 2_ 2,_ 1_ 2,_ 6,_ 2,_`, DO_D = `1,_ 1,_ 1_ 1,_ 6,_ 1,_ 5,_ 1,_`, DO_A = `5,_ 5,_ 5_ 5,_ 3_ 5,_ 2_ 5,_`, DO_B = `6,_ 6,_ 6_ 6,_ 5_ 6,_ 3_ 6,_`;
  MU.add('duel', {
    title: '龙争虎斗', key: 'D', bpm: 168, meter: 4, scale: '2 3 5 6 1\'', gain: 0.95, lowShelf: -4,
    voices: {
      eh: { inst: 'erhu', oct: 0, pan: -0.1 },
      su: { inst: 'suona', oct: 0, pan: 0.12 },
      pp: { inst: 'pipa', oct: 0, pan: 0.3 },
      stb: { inst: 'stab', oct: -1, gain: 0.75 },
      os: { inst: 'stab', oct: -1, pan: 0.05 },
      pad: { inst: 'strings', oct: -1, gain: 0.7 },
      hns: { inst: 'horns', oct: -1, pan: -0.25, gain: 0.85 },
      ls: { inst: 'lowstr', oct: -1, gain: 0.9 },
      tp: { inst: 'timpani', oct: -2 },
    },
    kit: {
      t: { inst: 'tanggu', art: 0, pan: 0.15 },
      D: { inst: 'dagu', art: 0 },
      k: { inst: 'tanggu', art: 1, pan: -0.15 },
      z: { inst: 'bangzi', pan: 0.3 },
      C: { inst: 'bo', pan: -0.3 },
      x: { inst: 'xiaoluo', pan: 0.35 },
      G: { inst: 'luo', pan: 0.2 },
    },
    pats: {
      open: { t: 'rrrrrrrrrrrrrrrr X...x.x.x.x.X...', C: '................ X...............', G: '................ X...............', x: '................ ....x...x...x...' },
      fight: { D: 'X.......X.x.....', t: '..x.x.x...x.x.xx', z: 'x...x...x...x...', k: '....x.......x...' },
      fightC: { C: 'X...............', D: 'X.......X.x.....', t: '..x.x.x...x.x.xx', z: 'x...x...x...x...', k: '....x.......x...' },
      fightX: { D: 'X.......X.x.....', t: '..x.x.x...x.x.xx', z: 'x.x.x.x.x.x.x.x.', x: '....x.......x...' },
      fill: { D: 'X...X...X.x.x.x.', t: 'x.x.x.x.xxxxrrrr', C: '...............X' },
      solo1: { t: 'X.x.x.X.x.x.X.x.', D: 'X.......X.......', z: 'x.x.x.x.x.x.x.x.' },
      solo2: { t: 'X.xxX.xxX.x.rrrr', D: 'X...X...X...X...', C: '...............X', x: '....x.......x...' },
      hb: { D: 'X..o............', z: '........o.......' },
      hbz: { D: 'X..o....X..o....', z: 'o...o...o...o...' },
      hbr: { D: 'X..o..o.X..o..o.', t: '........o.o.o.o.', z: 'o.o.o.o.o.o.o.o.' },
      hbr2: { D: 'X..o..o.X.o.rrrr', t: 'o.o.o.o.x.x.xxxx', C: '...............X' },
      hit: { C: 'X...............', D: 'X.....xxX...X...', t: '..x.x.....x.x.x.', G: 'x...............' },
    },
    sections: {
      intro: {
        tp: `!mp !< 2* 2* 2* 2* !f | 2:4 |`,
        dr: 'open',
      },
      A: {
        eh: `!f ${DUEL_THEME}`,
        os: `!f ${DO_E} | ${DO_E} | ${DO_E} | ${DO_D} | ${DO_D} | ${DO_A} | ${DO_B} | ${DO_E} |`,
        pad: `!mp 2+6+2':4 | 2+6+2':4 | 2+6+2':4 | 1+5+1':4 | 1+5+3':4 | 5,+2+5:4 | 6,+3+6:4 | 2+6+2':4 |`,
        tp: `!f 2:4 | 0:4 | 2:4 | 1:4 | 1:4 | 5,:4 | 6,:4 | 2_ 2_ 2 2 0 |`,
        dr: 'fightC fight*6 fill',
      },
      B: {
        su: `!f 5 - 6 5 | 3 - 2 0 | 5 - 6 1' | 2'~ - - 0 | 3' 2' 1' 6 | 5 6 1' 2' | 3'. 2'_ 1' 6 | 2'~ - - 0 |`,
        pp: `0:4 | 0 0 2'_ 1'_ 6_ 5_ | 0:4 | 0 0 3'_ 2'_ 1'_ 6_ | 0:4 | 0:4 | 0:4 | 0 0 6__ 1'__ 2'__ 3'__ 5'__ 3'__ 2'__ 1'__ |`,
        stb: `!mf 2+6:1 0 2+6:1 0 | 2+6:1 0 2+6_ 2+6_ 0 | 1+5:1 0 1+5:1 0 | 2+6:1 0 2+6_ 2+6_ 0 | 1+5:1 0 1+5:1 0 | 5,+2:1 0 5,+2:1 0 | 6,+3:1 0 6,+3:1 0 | 2+6:4 |`,
        os: `!f ${DO_E} | ${DO_E} | ${DO_D} | ${DO_E} | ${DO_D} | ${DO_A} | ${DO_B} | ${DO_E} |`,
        tp: `2:4 | 0:4 | 1:4 | 2:4 | 1:4 | 5,:4 | 6,:4 | 2:4 |`,
        dr: 'fightX*7 fill',
      },
      A2: {
        su: `!ff ${DUEL_THEME}`,
        eh: `!f ${DUEL_THEME}`,
        inst: { eh: 'cello' }, oct: { eh: -1 },   // 低八度由大提琴担任（二胡下不去）
        hns: `!f 2+6:4 | 2+6:4 | 2+6:4 | 1+5:4 | 1+5:4 | 5,+2:4 | 6,+3:4 | 2+6:4 |`,
        os: `!f ${DO_E} | ${DO_E} | ${DO_E} | ${DO_D} | ${DO_D} | ${DO_A} | ${DO_B} | ${DO_E} |`,
        pad: `!f 2+6+2':4 | 2+6+2':4 | 2+6+2':4 | 1+5+1':4 | 1+5+3':4 | 5,+2+5:4 | 6,+3+6:4 | 2+6+2':4 |`,
        tp: `!f 2:4 | 2 2 2 2 | 2:4 | 1:4 | 1:4 | 5,:4 | 6,:4 | 2_ 2_ 2 2 0 |`,
        dr: 'fightC fight*6 fill',
      },
      // 对峙：骤然收住，半速心跳 + 二胡颤音 + 定音鼓滚奏渐强，蓄势冲入琵琶快板
      D: {
        eh: `!mp 2:4~ | 3:2 2:2 | 6:4~ | 5:2 3:2 | !< 2:2* 3:2* | 5:2* 6:2* | 1':2* 6:2* | 2':4* !f |`,
        ls: `!mp 2,:4* | 2,:4* | 6,,:4* | 1,:2* 2,:2* | !< 2,:4* | 2,:4* | 1,:4* | 2,:4* !f |`,
        pad: `!p 2+6+2':4 | 2+6+3':4 | 6,+3+6:4 | 1+5+1':4 | !< 2+6+2':4 | 5,+2+6:4 | 1+5+1':4 | 2+6+2':4 !f |`,
        tp: `!p 2:4 | 0:4 | 2:4 | 0:4 | !< 2* 2* 2* 2* | 2* 2* 2* 2* | 2* 2* 2* 2* | 2* 2* 2* 2* !ff |`,
        dr: 'hb hb hb hbz hbz hbz hbr hbr2',
      },
      C: {
        pp: `!f 2'_ 1'_ 6_ 5_ 6_ 5_ 3_ 2_ | 3_ 5_ 6_ 1'_ 2':2 | 2'_ 1'_ 6_ 5_ 6_ 5_ 3_ 2_ | 3_ 5_ 6_ 1'_ 3':2 |
             5'_ 3'_ 2'_ 1'_ 2'_ 1'_ 6_ 5_ | 6_ 1'_ 2'_ 3'_ 2':2* | 2'+6':4* | 2':2 2 0 |`,
        os: `!f ${DO_E} | ${DO_E} | ${DO_E} | ${DO_E} | ${DO_D} | ${DO_E} | ${DO_E} | 2,:2 2, 0 |`,
        tp: `!f 2:4 | 0:4 | 2:4 | 0:4 | 1:4 | 2:4 | !< 2* 2* 2* 2* | !ff 2:2 2 0 |`,
        dr: 'solo1 solo1 solo1 solo2 solo1 solo1 solo2 fill',
      },
      // 收束：全奏顿音与鼓点，回到主题
      brk: {
        stb: `!ff 2+6+2':1 0 0 2+6+2'_ 2+6+2'_ | 0 2+6+2' 0 2+6+2' | 1+5+1':1 0 0 1+5+1'_ 1+5+1'_ | 2+6+2':2 0:2 |`,
        hns: `!f 2+6:1 0 0 2+6_ 2+6_ | 0 2+6 0 2+6 | 1+5:1 0 0 1+5_ 1+5_ | 2+6:2 0:2 |`,
        os: `!f ${DO_E} | ${DO_E} | ${DO_D} | 2,:2 0:2 |`,
        tp: `!f 2:1 0 0 2_ 2_ | 0 2 0 2 | 1:1 0 0 1_ 1_ | !< 2* 2* 2* 2* !ff |`,
        dr: 'hit hit hit fill',
      },
    },
    form: ['intro', 'A', 'B', 'A2', 'D', 'C', 'brk'],
    loopFrom: 'A',
  });

  // ====================================================================
  // 胜利（一次性） 1=D 宫调式 ♩=96 —— 霸业动机的号角式再现
  // ====================================================================
  MU.add('victory', {
    title: '凯旋', key: 'D', bpm: 96, meter: 4, scale: '1 2 3 5 6', loop: false, gain: 1.0,
    voices: {
      su: { inst: 'suona', oct: 0, pan: 0.08 },
      hn: { inst: 'horn', oct: 0, pan: -0.18 },
      hns: { inst: 'horns', oct: -1, pan: -0.2 },
      pad: { inst: 'strings', oct: -1 },
      bs: { inst: 'lowstr', oct: -2 },
      tp: { inst: 'timpani', oct: -2 },
      zh: { inst: 'zheng', oct: 0, pan: -0.3 },
      bell: { inst: 'bianzhong', oct: 0, pan: 0.3, gain: 0.8 },
    },
    kit: { D: { inst: 'dagu', art: 0 }, C: { inst: 'bo', pan: -0.3 }, G: { inst: 'luo', pan: 0.25 }, T: { inst: 'tamtam', pan: -0.15 } },
    pats: {
      v: { C: 'X............... ................ ................ X...............',
           G: '................ ................ ................ X...............',
           T: '................ ................ ................ X...............',
           D: 'X.......X...x.x. X.......X...x.x. X...X...X.x.x.xx X...............' },
    },
    sections: {
      A: {
        su: `!f 5,. 1_ 2 5 | 6 5 6 1' | 2'. 3'_ 2' 1'_ 2'_ | 1':4 |`,
        hn: `!mf 1. 5,_ 6, 1 | 1 3 2 3 | 5. 6_ 5 5 | 3:4 |`,
        hns: `!mf 1+5+3':4 | 4,+1+6:4 | 5,+2+5:4 | 1+5+3':4 |`,
        pad: `!mf 1+5+3':4 | 4,+1+6:4 | 5,+2+5:4 | 1+5+3':4 |`,
        bs: `!f 1:4 | 4,:4 | 5,:4 | 1:4 |`,
        tp: `!f 1:4 | 1:4 | 5 5 5 5 | 1:4* |`,
        zh: `0:4 | 0:4 | 0:4 | !f 1''@@:4 |`,
        dr: 'v',
      },
      B: {
        pad: `!mf !> 1+5+3':4 | 1+5+3':4 !pp |`,
        bell: `!mf 1':4 | 5:4 |`,
        bs: `!mp 1:4 | 1:4 |`,
      },
    },
    form: ['A', 'B'],
  });

  // ====================================================================
  // 战败（一次性） 1=F 羽调式（主音 D） ♩=66 —— 二胡哀叹，霸业动机的残影（倒影、羽调）
  // ====================================================================
  MU.add('defeat', {
    title: '残阳', key: 'F', bpm: 66, meter: 4, scale: '6, 1 2 3 5', loop: false, gain: 1.05,
    voices: {
      eh: { inst: 'erhu', oct: 0, pan: 0.05 },
      ls: { inst: 'lowstr', oct: -2 },
      pad: { inst: 'strings', oct: -1, gain: 0.8 },
      ch: { inst: 'choirOo', oct: -1, gain: 0.6 },
      qn: { inst: 'qin', oct: -2, pan: -0.2 },
    },
    kit: { T: { inst: 'tamtam', pan: -0.1 }, D: { inst: 'dagu', art: 0 } },
    pats: { e: { T: '................ ................ ................ ................ o...............', D: '................ ................ ................ ................ x...............' } },
    sections: {
      A: {
        qn: `!mf 6,:4 | 0:4 | 0:4 | 0:4 | 0:4 |`,
        eh: `!mp 3~ - 2. 1_ | 6, - 1\\ 6, | 1. 2_ 2 6, | 6,~:4 | 0:4 |`,
        pad: `!p 6,+3+6:4 | 4,+1+6:4 | 2+4+6:4 | 6,+3+6:4 | !> 6,+3+6:4 !pp |`,
        ch: `0:4 | !pp !< 4,+1+4:4 | 2+4+6:4 !p | !> 6,+3+6:4 | 6,+3+6:4 !pp |`,
        ls: `!mp 6,:4 | 4,:4 | 2,:4 | 6,:4 | 6,:4 |`,
        dr: 'e',
      },
    },
    form: ['A'],
  });

  // ====================================================================
  // 一统天下（终曲） 1=E 宫调式 ♩=66 —— 霸业动机的“完成式”，不再是标题曲的移调
  // 曲式：引子·编钟奏动机扩大(4) ‖: A 二胡·新主题(8) A2 圆号主题 + 笛子新对位(8)
  //       B 抒情旋律·太平(8) C 升高大二度（1=#F）：合唱以扩大时值唱霸业动机，二胡与笛子齐奏新的高音对旋律(8)
  //       尾声：经 II–V 回到 E，渐慢 66→50，合唱终止和弦 + 编钟 + 大锣(4) :‖
  // 新主题以动机开头（5. 1'_ 2' 5'），随即向上发展到高八度的 1''——标题曲是“问”，这里是“答”。
  // 和声：I–vi–IV–V | I–IV–ii–V–I（标题曲为 I–vi–IV–V 的反复）
  // ====================================================================
  const END_A = `5. 1'_ 2' 5' | 6'. 5'_ 3' 2' | 1' 6 1' 2' | 2':2 ; 3'_ 2'_ 1'_ 6_ |
             !mf 5. 1'_ 2' 5' | 1''. 6'_ 5' 3'_ 5'_ | 6'. 5'_ 2' 7 | 1'~ - - 0 |`;
  const E_I = `1+5+3'`, E_vi = `6,+3+1'`, E_IV = `4,+1+6`, E_V = `5,+2+7`, E_ii = `2+4+6`;
  // 第 4 小节前半为不含导音的 V（笛子的 4–3 挂留 E→D# 才干净）
  const E_PAD = `${E_I}:4 | ${E_vi}:4 | ${E_IV}:4 | 5,+2+5:2 ${E_V}:2 | ${E_I}:4 | ${E_IV}:4 | ${E_ii}:2 ${E_V}:2 | ${E_I}:4 |`;
  const E_BS = `1:4 | 6,:4 | 4,:4 | 5,:4 | 1:4 | 4,:4 | 2,:2 5,:2 | 1:4 |`;
  MU.add('ending', {
    title: '一统天下', key: 'E', bpm: 66, meter: 4, scale: '1 2 3 5 6', gain: 1.0,
    voices: {
      eh: { inst: 'erhu', oct: 0, pan: 0.1 },
      di: { inst: 'dizi', oct: 1, pan: 0.2, gain: 0.75 },
      xi: { inst: 'xiao', oct: 0, pan: -0.12 },
      hn: { inst: 'horn', oct: -1, pan: -0.18 },
      zh: { inst: 'zheng', oct: -1, pan: -0.32 },
      bell: { inst: 'bianzhong', oct: 0, pan: 0.28, gain: 0.85 },
      sh: { inst: 'sheng', oct: -1, pan: 0.2, gain: 0.8 },
      pad: { inst: 'strings', oct: -1 },
      ch: { inst: 'choir', oct: -1, gain: 0.85 },
      chO: { inst: 'choirOo', oct: -1, gain: 0.75 },
      hns: { inst: 'horns', oct: -1, pan: -0.2, gain: 0.85 },
      bs: { inst: 'lowstr', oct: -2 },
      tp: { inst: 'timpani', oct: -2 },
    },
    kit: {
      D: { inst: 'dagu', art: 0 }, k: { inst: 'dagu', art: 1, pan: 0.15 },
      G: { inst: 'luo', pan: 0.25 }, T: { inst: 'tamtam', pan: -0.2 }, C: { inst: 'bo', pan: -0.3 },
    },
    pats: {
      sw: { T: 'X............... ................ ................ ................' },
      soft: { D: 'o...............', k: '........o.......' },
      g1: { G: 'x...............', D: 'x...............', k: '........o.......' },
      mid: { D: 'x.......x.......', k: '....o.......o...' },
      grand: { G: 'X............... ................', T: 'x............... ................', C: 'X............... ................',
               D: 'X.......X..x.... X.......X..x.x.x', k: '....x.......x... ....x.......x...' },
      grand2: { C: 'x............... ................', D: 'X.......X..x.... X.......X..x.x.x', k: '....x.......x... ....x.......x...' },
      grandE: { C: 'x............... ................', D: 'X.......X..x.... X...x...x.x.rrrr', k: '....x.......x... ....x...........' },
      fin: { D: 'o............... x.......x...x.x. X............... ................',
             T: '................ ................ X............... ................',
             G: '................ ................ x............... ................' },
    },
    sections: {
      intro: {
        bell: `!mf 5,:2 1:2 | 2:2 5:2 | 3:2 2:2 | 1:4 |`,
        chO: `!pp !< 1+5+3':4 | 1+5+3':4 | 4,+1+6:4 | 5,+2+5:4 !mp |`,
        sh: `!pp 1+5:4 | 1+5:4 | 1+4:4 | 5,+2:4 |`,
        bs: `!p 1:4 | 1:4 | 4,:4 | 5,:4 |`,
        dr: 'sw',
      },
      A: {
        eh: `!mp ${END_A}`,
        zh: `!mp 1_ 5_ 2'_ 3'_ 5'_ 3'_ 2'_ 5_ | 6,_ 3_ 6_ 1'_ 3'_ 1'_ 6_ 3_ | 4,_ 1_ 4_ 6_ 1'_ 6_ 4_ 1_ | 5,_ 2_ 5_ 7_ 2'_ 7_ 5_ 2_ |
             1_ 5_ 2'_ 3'_ 5'_ 3'_ 2'_ 5_ | 4,_ 1_ 4_ 6_ 1'_ 6_ 4_ 1_ | 2,_ 6,_ 2_ 4_ 5,_ 2_ 5_ 7_ | 1_ 5_ 1'_ 3'_ 5'@:2 |`,
        sh: `!p 1+5:4 | 6,+3:4 | 4,+1:4 | 5,+2:4 | 1+5:4 | 4,+1:4 | 2+6:2 5,+2:2 | 1+5:4 |`,
        pad: `!p ${E_PAD}`,
        bs: `!mp ${E_BS}`,
        dr: 'g1 soft*7',
      },
      // 主题交给圆号（低一个八度），笛子奏全新的对位：主旋律上行时它下行，长音处它流动；
      // 第 4 小节 4–3 挂留（E→D#）、第 7 小节导音 D# 解决到 E
      A2: {
        hn: `!mp ${END_A}`,
        di: `!mp 0:2 3:2 | 1. 2_ 3 5 | 6:3 5_ 6_ | 1':2 7:2 | 1':2 ; 5 3 | 6 5 6 1' | 6:2 7 2' | 1':4~ |`,
        chO: `!p ${E_PAD}`,
        pad: `!mp ${E_PAD}`,
        zh: `!mp 1 5 1' 3'_ 5'_ | 6, 3 6 1'_ 3'_ | 4, 1 4 6_ 1'_ | 5, 2 5 7_ 2'_ | 1 5 1' 3'_ 5'_ | 4, 1 4 6_ 1'_ | 2, 6, 5, 2 | 1:2 1'@:2 |`,
        bs: `!mf ${E_BS}`,
        dr: 'mid*8',
      },
      B: {
        eh: `!mp 3 - 5 6 | 5 3 2 - | 1 2 3 5 | 2~ - - 0 | 3 - 5 6 | 1' 6 5 3 | 2 3 5 3_ 2_ | 1~ - - 0 |`,
        xi: `!p 0:4 | 1:4 | 6,:2 5,:2 | 6,:2 5,:2 | 1:4 | 6,:2 1:2 | 6,:2 5,:2 | 5,:3 0 |`,
        oct: { xi: 1 },
        pad: `!p 1+5+3':4 | 6,+3+1':4 | 1+4+6:2 1+5+3':2 | 5,+2+5:4 | 1+5+3':4 | 1+4+6:4 | 2+6+2':4 | 1+5+3':4 |`,
        bell: `!p 1':4 | 0:4 | 0:4 | 5:4 | 1':4 | 0:4 | 0:4 | 1':4 |`,
        bs: `!p 1:4 | 6,:4 | 4,:2 1:2 | 5,:4 | 1:4 | 4,:4 | 2:4 | 1:4 |`,
        zh: `!p 1:2 5 3' | 6,:2 3 1' | 1:2 4 6 | 5,:2 2 5 | 1:2 5 3' | 1:2 4 6 | 2:2 6 2' | !< 5:2* 5:2* !mf |`,
      },
      // 高潮：整段升高大二度（1=#F）。合唱以二倍时值唱霸业动机（5, 1 | 2 5 | 3 2 | 1），
      // 二胡与笛子同度齐奏新的对旋律；和声 I | V | I V | IV | I6 | ii V | IV V | I
      C: {
        tr: 2,
        ch: `!f 5,:2 1:2 | 2:2 5:2 | 3:2 2:2 | 1:4 | 5,:2 1:2 | 2:2 5:2 | 6:2 5:2 | 1':4 |`,
        eh: `!f 3' 2'_ 1'_ 5 1' | 2' 7 5 2'_ 3'_ | 5' 3' 2' 7 | 1':2 6 1' | 3'. 5'_ 3' 2' | 6 1' 7 2' | 6' 5' 2' 5 | 1':4~ |`,
        di: `!f 3' 2'_ 1'_ 5 1' | 2' 7 5 2'_ 3'_ | 5' 3' 2' 7 | 1':2 6 1' | 3'. 5'_ 3' 2' | 6 1' 7 2' | 6' 5' 2' 5 | 1':4 |`,
        oct: { ch: 1, di: -1 },
        bell: `!mf 1':4 | 0:4 | 0:4 | 6:4 | 3':4 | 0:4 | 0:4 | 1':4 |`,
        hns: `!mf 1+5:4 | 5,+2:4 | 1+5:2 5,+2:2 | 4,+1:4 | 3,+1:4 | 2+6:2 5,+2:2 | 4,+1:2 5,+2:2 | 1+5:4 |`,
        pad: `!f 1+5+3':4 | 5,+2+7:4 | 1+5+3':2 5,+2+7:2 | 4,+1+6:4 | 3,+1+5:4 | 2+4+6:2 5,+2+7:2 | 4,+1+6:2 5,+2+7:2 | 1+5+3':4 |`,
        bs: `!f 1:4 | 5,:4 | 1:2 5,:2 | 4,:4 | 3,:4 | 2,:2 5,:2 | 4,:2 5,:2 | 1:4 |`,
        tp: `!f 1:4 | 5:4 | 1:2 5:2 | 4:4 | 0:4 | 0:4 | 5_ 5_ 5 5:2 | 1:4 |`,
        zh: `!f 1'@@:2 0:2 | 5@:2 0:2 | 0:4 | 6@:2 0:2 | 3'@@:2 0:2 | 0:4 | 0:4 | 1:4* |`,
        dr: 'grand grand2 grand2 grandE',
      },
      // 尾声：#F 大三和弦即 E 调的 II（V/V），经 V 回到主和弦；渐慢到 ♩=50，合唱终止和弦、编钟 1'、大锣一击
      coda: {
        bpm: 66, bpmTo: 50,
        eh: `!mf 6 #4 6 1' | 7:2 2':2 | 1':4~ | 0:4 |`,
        ch: `!f 2+#4+6:4 | 5,+7,+2:4 | !> 1+5+3':4 | 1+5+3':4 !p |`,
        pad: `!mf 2+#4+6:4 | 5,+7,+2:4 | !> 1+5+3':4 | 1+5+3':4 !pp |`,
        bell: `!mf 2':4 | 7:4 | 1':4 | 0:4 |`,
        zh: `0:4 | 0:4 | !mf 1'@@:4 | 0:4 |`,
        bs: `!mf 2:4 | 5,:4 | 1:4 | 1:4 |`,
        tp: `!mp 2:4 | 5:2 5_ 5_ 5 | 1:4 | 0:4 |`,
        dr: 'fin',
      },
    },
    form: ['intro', 'A', 'A2', 'B', 'C', 'coda'],
    loopFrom: 'A',
  });

  // ====================================================================
  // 外交 / 事件「庙堂」 1=F 商调式（主音 G） ♩=66 —— 古琴、箫、编钟，典雅含蓄
  // 曲式：‖: A 箫与古琴(8) B 古琴独奏·编钟(8) A' 二胡与箫(8) 尾句(4) :‖
  // ====================================================================
  MU.add('council', {
    title: '庙堂', key: 'F', bpm: 66, meter: 4, scale: '1 2 3 5 6', gain: 1.05, fadeIn: 0.4, air: 4,
    voices: {
      xi: { inst: 'xiao', oct: 0, pan: -0.1 },
      eh: { inst: 'erhu', oct: 0, pan: 0.12 },
      qn: { inst: 'qin', oct: -1, pan: 0.18 },
      bell: { inst: 'bianzhong', oct: 0, pan: 0.3, gain: 0.7 },
      sh: { inst: 'sheng', oct: -1, pan: -0.2, gain: 0.7 },
      bs: { inst: 'lowstr', oct: -1, gain: 0.6 },   // 最低 Bb1（原 −2 八度到 29 Hz，扬声器放不出）
    },
    kit: { m: { inst: 'muyu', pan: 0.25 } },
    pats: { m2: { m: 'o............... ........o.......' } },
    sections: {
      A: {
        xi: `!mp 2 - 3 5 | 6 5 3 2 | 1 2 6, 5, | 6,~ - - 0 | 2 - 3 5 | 6 1'^ 6 5 | 3 2 1 6, | 2~ - - 0 |`,
        qn: `!mp 2:2 5,:2 | 6,:4 | 1:2 6,/:2 | 6,,:4 | 2:2 5,:2 | 4,:2 1:2 | 6,:2 5,:2 | 2,:4 |`,
        sh: `!pp 2+6:4 | 2+6:4 | 1+5:4 | 6,+3:4 | 2+6:4 | 4,+1:4 | 6,+3:4 | 2+6:4 |`,
        bs: `!p 2,:4 | 2,:4 | 1,:4 | 6,,:4 | 2,:4 | 4,,:4 | 6,,:4 | 2,:4 |`,
        dr: 'm2*4',
      },
      B: {
        qn: `!mf 5 - 6 5 | 3 2 1 2 | 3 5 6 1'/ | 6~ - - 0 | 5 3 2 1 | 6, 1 2 3 | 2 1 6, 5, | 6,~ - - 0 |`,
        bell: `!p 2:4 | 0:4 | 0:4 | 6,:4 | 0:4 | 0:4 | 0:4 | 2:4 |`,
        sh: `!pp 1+5:4 | 6,+3:4 | 1+5:4 | 2+6:4 | 1+5:4 | 6,+3:4 | 5,+2:4 | 6,+3:4 |`,
        bs: `!p 1,:4 | 6,,:4 | 1,:4 | 2,:4 | 1,:4 | 6,,:4 | 5,,:4 | 6,,:4 |`,
      },
      A2: {
        eh: `!mp 2 - 3 5 | 6 5 3 2 | 1 2 6, 1 | 6,~ - - 0 | 2 - 3 5 | 6 1'^ 6 5 | 3 2 1 6, | 2~ - - 0 |`,
        xi: `!p 0:4 | 0 0 6 5 | 3:4 | 0 0 3 5 | 6:4 | 0 0 1' 2' | 1':2 6:2 | 5:3 0 |`,
        qn: `!mp 2:2 5,:2 | 6,:4 | 1:2 6,/:2 | 6,,:4 | 2:2 5,:2 | 4,:2 1:2 | 6,:2 5,:2 | 2,:4 |`,
        sh: `!p 2+6:4 | 2+6:4 | 1+5:4 | 6,+3:4 | 2+6:4 | 4,+1:4 | 6,+3:4 | 2+6:4 |`,
        bs: `!p 2,:4 | 2,:4 | 1,:4 | 6,,:4 | 2,:4 | 4,,:4 | 6,,:4 | 2,:4 |`,
        dr: 'm2*4',
      },
      coda: {
        bell: `!mp 2:2 6,:2 | 5,:2 2:2 | 6,:4 | 2,:4 |`,
        qn: `!mp 0:4 | 0:4 | 2:2 6,:2 | 2,:4 |`,
        sh: `!pp 2+6:4 | 1+5:4 | 6,+3:4 | 2+6:4 |`,
      },
    },
    form: ['A', 'B', 'A2', 'coda'],
    loopFrom: 'A',
  });

  // ====================================================================
  // 冲锋乐句（叠加在战场曲上，audio.js 的 stinger）：A 羽调 ♩=150，主音 A（tonic 6,）
  // 播放时移调到当前战场曲的主音、速度取战场曲拍速的整数比，从主曲的下一拍进入。
  // 旋律只用主音、四度、五度（6 2 3）与空五度和声——对大调、小调、弗里吉亚、希贾兹等各地调式都不冲突。
  // 三个两小节变奏轮换（≈3.5 秒，短于攻击画面的 3.7 秒）；快速模式用一小节的 clash-short（≈1.7 秒）。
  // ====================================================================
  const CLASH_VOICES = {
    su: { inst: 'suona', oct: 0, pan: 0.1 },
    hns: { inst: 'horns', oct: -1, pan: -0.2 },
    tp: { inst: 'timpani', oct: -2 },
  };
  const CLASH_KIT = { D: { inst: 'dagu', art: 0 }, t: { inst: 'tanggu', art: 0, pan: 0.2 }, C: { inst: 'bo', pan: -0.3 }, G: { inst: 'luo', pan: 0.25 } };
  const clash = (key, title, pat, A) => MU.add(key, {
    title, key: 'C', bpm: 150, meter: 4, scale: '6, 1 2 3 5', tonic: '6,', loop: false, gain: 0.9,
    voices: CLASH_VOICES, kit: CLASH_KIT, pats: { c: pat }, sections: { A: Object.assign({ dr: 'c' }, A) }, form: ['A'],
  });
  // A：鼓滚奏蓄势，唢呐上行四度冲顶
  clash('clash', '冲锋', {
    D: 'o.o.o.o.x.x.xxXX X.....x.X.......', t: '........xxxxrrrr ..x...x.........',
    C: '................ X...............', G: '................ ........X.......',
  }, {
    su: `0:2 !mf !< 6,_ 6,_ 3_ 6_ | !f 2'. 3'_ 6':2 |`,
    hns: `0:4 | !f 2+6. 3+6_ 6,+3+6:2 |`,
    tp: `!mp !< 6* 6* 6* 6* !f | 6:2 6:2 |`,
  });
  // B：圆号先喊，唢呐应答
  clash('clash-b', '冲锋·呼应', {
    D: 'X...o.x.X....... X.x.X.x.X.......', t: '....o.o.....xxxx ..x...x.........',
    C: '................ X...............', G: '................ ........X.......',
  }, {
    su: `0 !f 3_ 6_ 2'. 3'_ | 6':3 0 |`,
    hns: `!f 6,+3:1 0 6,+3_ 6,+3_ 0 | 2+6:2 6,+3+6:2 |`,
    tp: `!f 6 0 6_ 6_ 0 | 6:2 6:2 |`,
  });
  // C：鼓为主，圆号空五度上行，唢呐只在最后长鸣
  clash('clash-c', '冲锋·擂鼓', {
    D: 'X.x.X.x.X.x.xxXX X.....x.X.......', t: 'x.x.x.x.xxxxrrrr ..x...x.........',
    C: '................ X...............', G: '................ ........X.......',
  }, {
    su: `0:4 | !f 6:2* !ff 6':2 |`,
    hns: `!mf !< 6,+3:2 2+6:2 | !ff 3+6+3':2 6,+3+6:2 |`,
    tp: `!mf !< 6_ 6_ 6 3_ 3_ 3 | !f 6:2 6:2 |`,
  });
  // 快速模式：一小节
  clash('clash-short', '冲锋·短', {
    D: 'x.x.x.xxX.......', t: 'xxxxrrrr........', C: '........X.......', G: '........X.......',
  }, {
    su: `!f 3_ 6_ 2'_ 3'_ 6':2 |`,
    hns: `0:2 !f 6,+3+6:2 |`,
    tp: `!f 6_ 6_ 6 6:2 |`,
  });
})();

;
/* ==== js/music-world.js ==== */
'use strict';
/* ==========================================================================
   背景音乐 · 各地域变奏（全新创作；记谱法见 js/music.js 文件头）
   SG.Sfx.setCulture(culture) 之后，map / battle 换成 key = 'map@<地域>' / 'battle@<地域>'。
   未覆盖的文化按 SG.Music.cultureFallback 回退（german → celt，tarim → kushan，sarmatian → steppe，
   yi → seasia，nanman → han；第三版 india → kushan（拉格曲），africa / moor → arab）。

   地域    曲目（map / battle）          调式 · 乐器
   wa      邪马台 / 倭国大乱            都节音阶（In，E / A）· 尺八 筝 筱笛 太鼓
   korea   三韩 / 高句丽                界面调（la 调式）12/8 长短 · 大笒 奚琴 伽倻琴 觱篥 太平箫 杖鼓 小金 钲 北
   steppe  漠北 / 控弦之士              五声（长调）12/8 马步 · 马头琴 呼麦 喉音 托布秀尔 萨满鼓 马蹄
   seasia  扶南 / 象兵                  斯连德罗（slendro）/ 佩洛格（pelog）音律 · 甘美兰 苏林笛 肯当鼓
   kushan  犍陀罗 / 贵霜铁骑            拉格 Yaman / Bhairav · 西塔尔 坦布拉 班苏里 塔布拉（三拍子 teental）
   persia  泰西封 / 安息箭雨            Shur / Chahargah 调式（含 1/4 音）· 奈伊 桑图尔 卡曼恰 通巴克 达夫 号角
   arab    帕尔米拉 / 沙漠铁骑          Maqam Rast（中立音）/ Hijaz · 乌德 卡龙 奈伊 达布卡（Maqsum / Saidi）
   roman   罗马和平 / 军团              多利亚 / 爱奥利亚 · 阿夫洛斯管 里拉琴 罗马号角 框鼓 战鼓
   celt    迷雾高地 / 战笛              多利亚慢歌 3/4 / 混合利底亚风笛进行曲 12/8 · 哨笛 竖琴 风笛 宝思兰 小军鼓
   ========================================================================== */
(function () {
  const MU = window.SG && window.SG.Music;
  if (!MU) return;

  // ---------------------------------------------------------------- 工具 --
  const J = a => a.join(' | ') + ' |';                       // 小节数组 → 谱
  const rep = (bar, n) => J(Array(n).fill(bar));
  const gal = c => `${c}:2 ${c} ${c}:2 ${c} ${c}:2 ${c} ${c}:2 ${c}`;   // 12/8 马步（长-短 ×4）
  const up = n => n.endsWith(',') ? n.slice(0, -1) : n + "'";
  // 甘美兰：由一个“锣段”（gongan，4 小节 × 4 拍的骨干旋律 balungan）派生各声部
  //   sr 骨干  pk 加花（每音两次，peking）  bn 博南 mipil（ab ab cd cd）  gd 金德尔八度
  //   kn 克农（每小节末拍）  kp 肯普尔（2–4 小节第 2 拍）  gg 大锣（段末）
  function gongan(bal) {
    const bars = bal.split('|').map(s => s.trim()).filter(Boolean).map(b => b.split(/\s+/));
    return {
      sr: J(bars.map(b => b.join(' '))),
      pk: J(bars.map(b => b.map(n => `${n}_ ${n}_`).join(' '))),
      bn: J(bars.map(b => `${b[0]}_ ${b[1]}_ ${b[0]}_ ${b[1]}_ ${b[2]}_ ${b[3]}_ ${b[2]}_ ${b[3]}_`)),
      gd: J(bars.map(b => b.map(n => `${n}_ ${up(n)}_`).join(' '))),
      kn: J(bars.map(b => `0:3 ${b[3]}`)),
      kp: J(bars.map((b, i) => i ? `0 ${b[1]} 0:2` : '0:4')),
      gg: J(bars.map((b, i) => i === bars.length - 1 ? `0:3 ${b[3]}` : '0:4')),
    };
  }
  function cat() {   // 把多个锣段首尾相接
    const o = {};
    for (const g of arguments) for (const k in g) o[k] = (o[k] ? o[k] + ' ' : '') + g[k];
    return o;
  }

  // ======================================================================
  // 倭 · 战略地图「邪马台」 1=C 都节音阶（E F A B C，主音 E） ♩=66
  // 尺八独吟，筝的分解和弦如水波；B 段筝奏新旋律、尺八应答；A' 尺八登上高音 E 后以 F→E 收束
  // 曲式：引子(2) ‖: A(8) B(8) A'(8) 尾(2) :‖  ≈ 7 + 95 秒
  // ======================================================================
  {
    const kE = `3,_ 7,_ 3_ 4_ 7:2`, kAm = `6,_ 3_ 6_ 7_ 1':2`, kF = `4,_ 1_ 4_ 6_ 1':2`;
    const KE = `3,_ 7,_ 3_ 4_ 7_ 4_ 3_ 7,_`, KAm = `6,_ 3_ 6_ 7_ 1'_ 7_ 6_ 3_`, KF = `4,_ 1_ 4_ 6_ 1'_ 6_ 4_ 1_`;
    const E = `3+7+3':4`, Am = `3+6+1':4`, F = `4+1'+3':4`;
    MU.add('map@wa', {
      title: '邪马台', key: 'C', bpm: 66, meter: 4, scale: "3 4 6 7 1'", gain: 1.15,
      voices: {
        sk: { inst: 'shakuhachi', oct: 0, pan: -0.06 },
        ko: { inst: 'koto', oct: 0, pan: 0.24 },
        kl: { inst: 'koto', oct: 0, pan: -0.3, gain: 0.8 },
        pad: { inst: 'strings', oct: -1, gain: 0.5 },
        cho: { inst: 'choirOo', oct: -1, gain: 0.45 },
        bs: { inst: 'lowstr', oct: -2, gain: 0.75 },
      },
      kit: { D: { inst: 'taiko', art: 0 }, k: { inst: 'taiko', art: 1, pan: 0.2 }, s: { inst: 'taiko', art: 2, pan: -0.2 } },
      pats: {
        don: { D: 'o...............' },
        ka: { k: '............o.o.' },
        shime: { s: 'o.......o...o...', k: '....o.......o...' },
        shimeE: { s: 'o.......o.o.oooo', k: '....o...........' },
        walk: { D: 'o.......o.......', s: '....o.......o...', k: '..........o...o.' },
      },
      sections: {
        intro: {
          ko: `!mp 0:2 3'&:2 | 0:4 |`,
          kl: `!p ${kE} | ${kE} |`,
          pad: `!pp ${E} | ${E} |`,
          bs: `!p 3:4 | 3:4 |`,
          dr: 'don _',
        },
        A: {
          sk: `!mp 3:2 4 6 | 7:3 1'_ 7_ | 6 4 6. 4_ | 3~:4 ; | 6/:2 7 1' | 7. 6_ 4 6 | 7 1' 7 6 | 7~:3 0 |`,
          kl: `!p ${kE} | ${kE} | ${kAm} | ${kE} | ${kAm} | ${kF} | ${kAm} | ${kE} |`,
          pad: `!pp ${E} | ${E} | ${Am} | ${E} | ${Am} | ${F} | ${Am} | ${E} |`,
          bs: `!p 3:4 | 3:4 | 6:4 | 3:4 | 6:4 | 4:4 | 6:4 | 3:4 |`,
          dr: 'don _ _ ka don _ _ ka',
        },
        B: {
          ko: `!mf 6:2 3' 4'_ 3'_ | 1':2 7 6 | 4 6 1' 7_ 6_ | 7:4* | 6:2 3' 6' | 4':2 3' 1'_ 7_ | 6 4 6 7 | 3':4* |`,
          sk: `0:4 | 0:4 | 0:4 | 0:2 !mp 6_ 7_ 1'/ | 0:4 | 0:4 | 0:4 | 0:2 1'_ 7_ 6 |`,
          kl: `!mp ${KAm} | ${KAm} | ${KF} | ${KE} | ${KAm} | ${KF} | ${KF} | ${KE} |`,
          pad: `!p ${Am} | ${Am} | ${F} | ${E} | ${Am} | ${F} | ${F} | ${E} |`,
          cho: `!pp ${Am} | ${Am} | ${F} | ${E} | !< ${Am} | ${F} | ${F} | ${E} !p |`,
          bs: `!mp 6:4 | 6:4 | 4:4 | 3:4 | 6:4 | 4:4 | 4:4 | 3:4 |`,
          dr: 'shime*7 shimeE',
        },
        A2: {
          sk: `!mf 3:2 4 6 | 7:3 1'_ 7_ | 6 4 6. 4_ | 3~:4 ; | 6/:2 7 1' | 3':3~ 1'_ 7_ | 1' 7 6 4 | 3~:4 |`,
          ko: `!mp 0:4 | 0:2 3'_ 1'_ 7 | 0:4 | 0 3_ 4_ 6 7 | 6:2 7 1' | 3':3* 1'_ 7_ | 1' 7 6 4 | 3:4* |`,
          kl: `!mp ${KE} | ${KE} | ${KAm} | ${KE} | ${KAm} | ${KAm} | ${KF} | ${KE} |`,
          pad: `!p ${E} | ${E} | ${Am} | ${E} | !< ${Am} | ${Am} | ${F} | ${E} !mp |`,
          cho: `0:4 | 0:4 | 0:4 | 0:4 | !p ${Am} | 3+6+3':4 | ${F} | ${E} |`,
          bs: `!mp 3:4 | 3:4 | 6:4 | 3:4 | 6:4 | 6:4 | 4:4 | 3:4 |`,
          dr: 'walk*7 shimeE',
        },
      },
      form: ['intro', 'A', 'B', 'A2', 'intro'],
      loopFrom: 'A',
    });
  }

  // ======================================================================
  // 倭 · 战场「倭国大乱」 1=F 都节音阶（A Bb D E F，主音 A） ♩=132
  // 太鼓群（大太鼓、长胴、締太鼓、当り鉦）驱动；尺八吹主题，筝轮指与十六分音符快弹，
  // C 段筱笛长鸣、圆号与合唱渐强，A' 全奏（筱笛高八度重奏主题）
  // 曲式：引子(4) ‖: A(8) B(8) C(8) A'(8) 太鼓独奏(4) :‖  ≈ 7 + 65 秒
  // ======================================================================
  {
    const OA = `3,_ 3,_ 3_ 3,_ 4_ 3,_ 7,_ 6,_`, OBb = `4,_ 4,_ 4_ 4,_ 6_ 4,_ 1_ 6,_`, OF = `1,_ 1,_ 1_ 1,_ 3_ 1,_ 7,_ 6,_`,
      OD = `6,_ 6,_ 6_ 6,_ 1'_ 6,_ 3_ 7,_`, OE = `7,,_ 7,,_ 7,_ 7,,_ 1_ 7,,_ 4,_ 3,_`, OBbE = `4,_ 4,_ 4_ 4,_ 7,,_ 7,,_ 7,_ 7,,_`;
    const hA = `3+7+3'`, hBb = `4+6+1'`, hF = `1+3+7`, hD = `6,+1+3`, hE = `7,+3+7`;
    const THEME = `3 - 4 6 | 7:2 6 4 | 3 4 6 1' | 7~:3 0 | 6 - 7 1' | 3':2 1' 7 | 6 4 7. 6_ | 3~:3 0 |`;
    const RA = `3__ 4__ 6__ 7__ 1'__ 7__ 6__ 4__ 3__ 4__ 6__ 7__ 1'__ 3'__ 1'__ 7__`,
      RF = `1__ 3__ 4__ 6__ 7__ 6__ 4__ 3__ 1__ 3__ 4__ 6__ 1'__ 7__ 6__ 4__`,
      RD = `6,__ 7,__ 1__ 3__ 4__ 3__ 1__ 7,__ 6,__ 7,__ 1__ 3__ 6__ 4__ 3__ 1__`,
      RE = `7,__ 1__ 3__ 4__ 6__ 4__ 3__ 1__ 7,__ 1__ 3__ 4__ 7__ 6__ 4__ 3__`;
    MU.add('battle@wa', {
      title: '倭国大乱', key: 'F', bpm: 132, meter: 4, scale: "3 4 6 7 1'", gain: 0.95,
      voices: {
        sk: { inst: 'shakuhachi', oct: 0, pan: -0.08 },
        sb: { inst: 'shinobue', oct: 0, pan: 0.15, gain: 0.8 },
        ko: { inst: 'koto', oct: 0, pan: 0.3 },
        os: { inst: 'stab', oct: -1, pan: 0.05 },
        ls: { inst: 'lowstr', oct: -2 },
        hns: { inst: 'horns', oct: -1, pan: -0.25, gain: 0.85 },
        cho: { inst: 'choir', oct: -1, gain: 0.7 },
        tp: { inst: 'timpani', oct: -2 },
      },
      kit: {
        O: { inst: 'wardrum', art: 0 },             // 大太鼓
        D: { inst: 'taiko', art: 0, pan: -0.08 },   // 长胴太鼓
        k: { inst: 'taiko', art: 1, pan: 0.2 },     // 鼓边（ka）
        s: { inst: 'taiko', art: 2, pan: -0.22 },   // 締太鼓
        x: { inst: 'kkwaeng', art: 1, pan: 0.35 },  // 当り鉦
      },
      pats: {
        i1: { O: 'X...............', s: '........o.o.o.o.' },
        i2: { O: 'X.......X.......', s: 'o.o.o.o.o.o.o.o.', k: '....x.......x...' },
        i3: { O: 'X.......X.......', D: '....x.x.....x.x.', s: 'o.o.o.o.o.o.o.o.' },
        i4: { O: 'X...X...X...X...', D: 'X.x.X.x.XxxxXXXX', s: 'rrrrrrrrrrrrrrrr' },
        dA: { D: 'X.....x.X.......', k: '....x.......x...', s: 'o.o.o.o.o.o.o.o.' },
        dA2: { O: 'X...............', D: 'X.....x.X...x.x.', k: '....x.........x.', s: 'o.o.o.o.o.o.x.x.' },
        dB: { O: 'X.......X.......', D: '....x.x.....x.xx', k: '..x.......x.....', x: 'x...x...x...x...' },
        dB2: { O: 'X.......X.......', D: '....x.x...x.x.xx', k: '..x.......x.....', x: 'x...x...x...x...' },
        dBr: { O: 'X...X...X...X...', D: 'X.x.X.x.XxxxXXXX', s: '........rrrrrrrr' },
        dC: { D: 'X...x...X...x...', s: 'o.o.o.o.o.o.o.o.', x: 'x.x.x.x.x.x.x.x.', k: '..x...x...x...x.' },
        dC2: { D: 'X...x...X.x.x.x.', s: 'o.o.o.o.x.x.xxxx', x: 'x.x.x.x.x.x.x.x.' },
        dT: { O: 'X.......X.......', D: 'X..x..x.X..x.xx.', k: '....x.......x...', s: 'o.o.o.o.o.o.o.o.', x: 'x...x...x...x...' },
        dT2: { O: 'X.......X...X...', D: 'X..x..x.X.x.xxxx', k: '....x...........', s: 'o.o.o.o.o.o.rrrr' },
        so1: { O: 'X.......X.......', D: '....X.X.....X.X.', k: 'x.x.....x.x.....' },
        so2: { O: 'X...............', D: 'X.X.X.X.X.xxX.X.', s: 'o.o.o.o.o.o.o.o.' },
        so3: { O: 'X.......X...X...', D: 'X.X.X.X.XxXxXXXX', s: 'rrrrrrrrrrrrrrrr', x: 'X...............' },
      },
      sections: {
        intro: {
          os: `0:4 | 0:4 | !mf ${OA} | !< ${OA} !f |`,
          ls: `!mf 3:4 | 3:4 | 3:4 | 3:4 |`,
          tp: `!mf 3:4 | 0:4 | 3:4 | !< 3* 3* 3* 3* !f |`,
          ko: `0:4 | !mf 0:2 3'&:2 | 0:4 | 0:2 !f 3'&:2 |`,
          dr: 'i1 i2 i3 i4',
        },
        A: {
          sk: `!f ${THEME}`,
          os: `!f ${OA} | ${OBb} | ${OF} | ${OE} | ${OD} | ${OF} | ${OBbE} | ${OA} |`,
          ls: `!f 3:4 | 4:4 | 1:4 | 7,:4 | 6,:4 | 1:4 | 4:2 7,:2 | 3:4 |`,
          tp: `!f 3:4 | 0:4 | 0:4 | 7,:2 7,_ 7,_ 7, | 6,:4 | 0:4 | 0:4 | 3_ 3_ 3 3 0 |`,
          dr: 'dA dA dA dA2 dA dA dA dA2',
        },
        B: {
          sk: `!mf 6, - 7, 1 | 3 1 7, 6, | 4,:3 6,_ 7,_ | 6,~:3 0 | 6, - 7, 1 | 3 4 6 4 | 3 1 7, 1 | 7,~:3 0 |`,
          ko: `!mf 6,+3+6:2* 0:2 | 0 6_ 7_ 1' 3' | 4,+1+4:2* 0:2 | 0 6_ 7_ 1' 6 | 6,+3+6:2* 0:2 | 0 3_ 4_ 6 7 | 1+3+1':2* 7,+3+7:2* | 7:4* |`,
          os: `!mf ${OD} | ${OD} | ${OBb} | ${OD} | ${OD} | ${OBb} | ${OF} | ${OE} |`,
          ls: `!f 6,:4 | 6,:4 | 4:4 | 6,:4 | 6,:4 | 4:4 | 1:4 | 7,:4 |`,
          hns: `!mp ${hD}:4 | ${hD}:4 | ${hBb}:4 | ${hD}:4 | !< ${hD}:4 | ${hBb}:4 | ${hF}:4 | ${hE}:4 !f |`,
          tp: `!f 6,:4 | 0:4 | 4:4 | 0:4 | 6,:4 | 0:4 | 1:2 1 1 | 7,* 7,* 7,* 7,* |`,
          dr: 'dB dB dB dB2 dB dB dB dBr',
        },
        C: {
          ko: `!mf ${RA} | ${RA} | ${RF} | ${RE} | !< ${RD} | ${RF} | ${RA} | ${RE} !f |`,
          sb: `!f 3':4~ | 0:4 | 1':3 7 | 7:4~ | 6':4~ | 0:2 4' 3' | 1':2 3':2 | 7':4~ |`,
          os: `!f ${OA} | ${OA} | ${OF} | ${OE} | ${OD} | ${OF} | ${OA} | ${OE} |`,
          ls: `!f 3:4 | 3:4 | 1:4 | 7,:4 | 6,:4 | 1:4 | 3:4 | 7,:4 |`,
          hns: `!mf ${hA}:4 | ${hA}:4 | ${hF}:4 | ${hE}:4 | !< ${hD}:4 | ${hF}:4 | ${hA}:4 | ${hE}:4 !ff |`,
          cho: `0:4 | 0:4 | 0:4 | 0:4 | !mp !< ${hD}:4 | ${hF}:4 | ${hA}:4 | ${hE}:4 !f |`,
          tp: `!f 3:4 | 0:4 | 1:4 | 7,:4 | 6,:4 | 1:4 | 3:4 | !< 7,* 7,* 7,* 7,* !ff |`,
          dr: 'dC dC dC dC2 dC dC dC2 dBr',
        },
        A2: {
          from: 'A',
          sb: `!f ${THEME}`,
          oct: { sb: 1 },
          hns: `!f ${hA}:4 | ${hBb}:4 | ${hF}:4 | ${hE}:4 | ${hD}:4 | ${hF}:4 | ${hBb}:2 ${hE}:2 | ${hA}:4 |`,
          cho: `!f ${hA}:4 | ${hBb}:4 | ${hF}:4 | ${hE}:4 | ${hD}:4 | ${hF}:4 | ${hBb}:2 ${hE}:2 | ${hA}:4 |`,
          ko: `!f ${hA}:2* 0:2 | ${hBb}:2* 0:2 | ${hF}:2* 0:2 | ${hE}:2* 0:2 | ${hD}:2* 0:2 | ${hF}:2* 0:2 | ${hBb}:2* ${hE}:2* | 3'&:4 |`,
          dr: 'dT dT dT dT2 dT dT dT dT2',
        },
        brk: {
          os: `0:4 | 0:4 | !mf ${OA} | !< ${OA} !f |`,
          ls: `!mf 3:4 | 0:4 | 3:4 | 3:4 |`,
          dr: 'so1 so2 so1 so3',
        },
      },
      form: ['intro', 'A', 'B', 'C', 'A2', 'brk'],
      loopFrom: 'A',
    });
  }

  // ======================================================================
  // 高句丽·百济·新罗 · 战略地图「三韩」 1=Eb 界面调（la 调式，主音 C） 12/8 古格里长短 ♪=186
  // 大笒吹奏 la 上的深揉（弄弦）、re→do 的折音；伽倻琴以散调的拨弦与滑按应答；B 段奚琴登高
  // 曲式：引子·伽倻琴(2) ‖: A 大笒(8) B 奚琴(8) A' 大笒 + 奚琴(8) :‖  ≈ 8 + 93 秒
  // ======================================================================
  {
    const C5 = `6,+3+6:12`, F4 = `2+5+1':12`, Eb = `1+3+5:12`, Fs = `2+5+6:12`;
    const DG_A = `6,:6~ 1:3 2:3 | 3:6~ 2:3 1:3\\ | 2:3 3:3 5:3 3:3 | 6:9~ 0:3 | 5:3 3:3 2:3 3:2 5 | 3:6~ 2:3 1:3 | 6,:3 1:3 2:3 1:2 6, | 6,:9~ 0:3 |`;
    MU.add('map@korea', {
      title: '三韩', key: 'Eb', bpm: 186, meter: 12, scale: '6, 1 2 3 5', gain: 1.05,
      accents: [1.1, 0.86, 0.9, 1.0, 0.86, 0.9, 1.05, 0.86, 0.9, 1.0, 0.86, 0.9],
      voices: {
        dg: { inst: 'daegeum', oct: 0, pan: -0.08 },
        hg: { inst: 'haegeum', oct: 0, pan: 0.22 },
        gy: { inst: 'gayageum', oct: 0, pan: -0.25 },
        gl: { inst: 'gayageum', oct: -1, pan: 0.3, gain: 0.85 },
        pad: { inst: 'strings', oct: -1, gain: 0.45 },
        bs: { inst: 'lowstr', oct: -2, gain: 0.7 },
      },
      kit: { J: { inst: 'janggu', art: 2 }, d: { inst: 'janggu', art: 1, pan: 0.2 }, j: { inst: 'janggu', art: 0, pan: -0.15 }, B: { inst: 'buk', art: 0, pan: -0.1 }, G: { inst: 'jing', pan: 0.1 } },
      pats: {
        gG: { _step: 1, G: 'o...........' },
        gut: { _step: 1, J: 'x.....o.....', d: '...o.o...o.o' },
        gutB: { _step: 1, J: 'x.....x.....', d: '...x.o...x.o', j: '.........o..' },
        gutE: { _step: 1, J: 'x.....x.....', d: '...x.o.x.xxx', B: 'x.....x.....' },
        gutG: { _step: 1, G: 'o...........', J: 'x.....x.....', d: '...x.o...x.o' },
      },
      sections: {
        intro: {
          gy: `!mf 6,:3~ 3:3 2:2 1 6,:3~ | 1:3\\ 2 1 6, 6,:6~ |`,
          gl: `!mp 6,:6 0:6 | 3,:6 6,:6 |`,
          pad: `!pp ${C5} | ${C5} |`,
          dr: 'gG _',
        },
        A: {
          dg: `!mp ${DG_A}`,
          gy: `!p 6,:6 3:6 | 3:6 1:6 | 2:6 5:6 | 0:3 !mp 6 5 3 2:3 1:3\\ | !p 5:6 3:6 | 3:6 1:6 | 6,:6 2:6 | 0:3 !mp 3 2 1 6,:6~ |`,
          gl: `!p 6,:6 3,:6 | 6,:6 3,:6 | 2,:6 6,:6 | 6,:6 3,:6 | 3,:6 6,:6 | 6,:6 3,:6 | 2,:6 6,:6 | 6,:12 |`,
          pad: `!pp ${C5} | ${C5} | ${F4} | ${C5} | ${Eb} | ${C5} | ${Fs} | ${C5} |`,
          bs: `!p 6,:12 | 6,:12 | 2:12 | 6,:12 | 1:12 | 6,:12 | 2:12 | 6,:12 |`,
          dr: 'gutG gut*7',
        },
        B: {
          hg: `!mf 3:6~ 5:3 6:3 | 1':6~ 6:3 5:3 | 6:3 5:3 3:3 2:3 | 3:9~ 0:3 | 5:3 6:3 1':3 2':3 | 3':6~ 2':3 1':3\\ | 6:3 5:3 3:3 5:2 6 | 6:9~ 0:3 |`,
          dg: `0:12 | 0:12 | 0:12 | 0:6 !p 6:3 5:3 | 0:12 | 0:12 | 0:12 | 0:6 3:3 2:3 |`,
          gy: `!mp 6,:3 3:3 6:3 3:3 | 1:3 5:3 1':3 5:3 | 2:3 6:3 2':3 6:3 | 3:3 6:3 3':3~ 0:3 | 1:3 5:3 1':3 5:3 | 3:3 6:3 3':3 6:3 | 2:3 5:3 6:3 5:3 | 6,:3 3:3 6:6~ |`,
          gl: `!mp 6,:6 3,:6 | 1:6 5,:6 | 2,:6 6,:6 | 3,:6 6,:6 | 1:6 5,:6 | 3,:6 6,:6 | 2,:6 6,:6 | 6,:12 |`,
          pad: `!p ${C5} | ${Eb} | ${F4} | ${C5} | ${Eb} | ${C5} | ${Fs} | ${C5} |`,
          bs: `!p 6,:12 | 1:12 | 2:12 | 6,:12 | 1:12 | 6,:12 | 2:12 | 6,:12 |`,
          dr: 'gutB*7 gutE',
        },
        A2: {
          from: 'A',
          dg: `!mf ${DG_A}`,
          hg: `!mp 6,:12~ | 3:12~ | 2:6 5:6 | 6:12~ | 5:6 2:6 | 3:12~ | 6,:6 2:6 | 6,:12~ |`,
          pad: `!p ${C5} | ${C5} | ${F4} | ${C5} | ${Eb} | ${C5} | ${Fs} | ${C5} |`,
          dr: 'gutG gutB*6 gutE',
        },
      },
      form: ['intro', 'A', 'B', 'A2'],
      loopFrom: 'A',
    });
  }

  // ======================================================================
  // 高句丽 · 战场「高句丽」 1=F 界面调（主音 D） 12/8 紧中中长短 ♪=330（附点四分 = 110）
  // 农乐的小金领奏、杖鼓与北、钲标示大拍；太平箫吹主题，觱篥与奚琴对答，伽倻琴疾奏
  // 曲式：引子(2) ‖: A 太平箫(8) B 觱篥 + 奚琴(8) C 农乐鼓段(8) A' 全奏(8) 收(4) :‖  ≈ 4 + 79 秒
  // ======================================================================
  {
    const OSD = `6,:2 6, 6,:2 3, 6,:2 6, 1:2 6,`, OSF = `1:2 1 1:2 5, 1:2 1 3:2 1`, OSG = `2:2 2 2:2 6, 2:2 2 5:2 2`, OSC = `5,:2 5, 5,:2 2, 5,:2 5, 1:2 5,`;
    const R1 = `6, 1 2 3 5 3 2 1 6, 1 2 3`, R2 = `5 6 1' 6 5 3 2 3 5 6 5 3`, R3 = `1 2 3 5 6 5 3 2 1 2 3 5`, R4 = `6 5 3 2 1 6, 1 2 3 2 1 6,`;
    const Dm = `6,+1+3`, F = `1+3+5`, Gs = `2+5+6`, C = `5,+2+5`;
    const THEME = `6,:3 1:3 2:3 3:3 | 5:3 3:2 2 1:3 6,:3 | 1:3 2:3 3:2 5 6:3 | 6:9~ 0:3 | 6:3 5:2 3 5:3 3:3 | 2:3 3:2 2 1:3 2:3 | 3:3 1:3 6,:2 5, 6,:3 | 6,:9~ 0:3 |`;
    MU.add('battle@korea', {
      title: '高句丽', key: 'F', bpm: 330, meter: 12, scale: '6, 1 2 3 5', gain: 0.95,
      accents: [1.15, 0.84, 0.9, 1.05, 0.84, 0.9, 1.1, 0.84, 0.9, 1.05, 0.84, 0.9],
      voices: {
        tp: { inst: 'suona', oct: 0, pan: 0.1 },          // 太平箫
        pr: { inst: 'piri', oct: 0, pan: -0.12 },
        hg: { inst: 'haegeum', oct: 0, pan: 0.25 },
        gy: { inst: 'gayageum', oct: 0, pan: -0.3, gain: 0.9 },
        os: { inst: 'stab', oct: -1 },
        ls: { inst: 'lowstr', oct: -2 },
        hns: { inst: 'horns', oct: -1, pan: -0.2, gain: 0.85 },
        ti: { inst: 'timpani', oct: -2 },
      },
      kit: {
        K: { inst: 'kkwaeng', art: 0, pan: 0.3 }, k: { inst: 'kkwaeng', art: 1, pan: 0.3 },
        J: { inst: 'janggu', art: 2 }, d: { inst: 'janggu', art: 1, pan: 0.15 }, j: { inst: 'janggu', art: 0, pan: -0.15 },
        B: { inst: 'buk', art: 0, pan: -0.2 }, b: { inst: 'buk', art: 1, pan: -0.2 }, G: { inst: 'jing', pan: 0.05 },
      },
      pats: {
        i1: { _step: 1, G: 'X...........', K: 'X.....X.....', B: 'X.....X.....' },
        i2: { _step: 1, K: 'X.xX.xX.xXxx', J: 'X..X..X..XXX', B: 'X..X..X..X..' },
        pA: { _step: 1, K: 'X.xX.xX.xX.x', J: 'X.....X.....', d: '...x.....x..', B: 'X...........' },
        pA2: { _step: 1, K: 'X.xX.xX.xXxx', J: 'X.....X..x..', d: '..x..x..x..x', B: 'X.....X.....' },
        pE: { _step: 1, G: 'X...........', K: 'X.xX.xXxxXxx', J: 'X..X..X..XXX', B: 'X..X..X..X..' },
        pB: { _step: 1, k: 'x.xx.xx.xx.x', J: 'X.....X.....', d: '...x.x...x.x', j: '......o.....', B: 'X...........' },
        pBE: { _step: 1, G: 'X...........', k: 'x.xx.xx.xx.x', J: 'X.....X..XXX', d: '...x.x......', B: 'X.....X.....' },
        pC1: { _step: 1, K: 'X.xX.xX.xX.x', J: 'X..x..X..x..', d: '.x..x..x..x.', B: 'X.....X.....', b: '...x.....x..' },
        pC2: { _step: 1, K: 'XxxXxxXxxXxx', J: 'X.xX.xX.xX.x', B: 'X..X..X..X..' },
        pC3: { _step: 1, G: 'X...........', K: 'X..X..X..X..', J: 'X.....X.....', B: 'X.....X.....', b: '..x..x..x..x' },
        pT: { _step: 1, K: 'X.xX.xX.xX.x', J: 'X..x..X..x..', d: '.x..x..x..x.', B: 'X.....X..X..' },
        pTE: { _step: 1, G: 'X...........', K: 'XxxXxxXxxXXX', J: 'X..X..X..XXX', B: 'X..X..X..XXX' },
        pK1: { _step: 1, G: 'X...........', K: 'X.xX.xX.xX.x', B: 'X.....X.....' },
        pK2: { _step: 1, K: 'X.xx.xX.xxXX', J: 'X..X..X..X..', B: 'X..X..X..XXX' },
      },
      sections: {
        intro: {
          os: `0:12 | !mf !< ${OSD} !f |`,
          ti: `!mf 6,:12 | !< 6,:3* 6,:3* 6,:3* 6,:3* !f |`,
          dr: 'i1 i2',
        },
        A: {
          tp: `!f ${THEME}`,
          os: `!f ${OSD} | ${OSF} | ${OSF} | ${OSD} | ${OSD} | ${OSG} | ${OSF} | ${OSD} |`,
          ls: `!f 6,:12 | 1:12 | 1:12 | 6,:12 | 6,:12 | 2:12 | 1:12 | 6,:12 |`,
          gy: `0:12 | 0:12 | 0:12 | 0:6 !mf 6 5 3 2 1 6, | 0:12 | 0:12 | 0:12 | 0:6 3 2 1 6, 5, 6, |`,
          ti: `!f 6,:12 | 0:12 | 1:12 | 6,:6 6,:3 6,:3 | 6,:12 | 0:12 | 1:12 | 6,:3 6,:3 6,:6 |`,
          dr: 'pA pA pA pA2 pA pA pA pE',
        },
        B: {
          pr: `!mf 3:6 2:3 1:3 | 6,:3 1:3 2:6 | 3:3 5:3 3:3 2:3 | 1:9~ 0:3 | 2:6 3:3 5:3 | 6:3 5:3 3:6 | 2:3 1:3 6,:3 1:3 | 2:9~ 0:3 |`,
          hg: `0:12 | 0:6 !mp 6:3 5:3 | 0:12 | 0:6 3:3 5:3 | 0:12 | 0:6 1':3 6:3 | 0:12 | 0:6 6:3 1':3 |`,
          gy: `!mp ${R1} | ${R1} | ${R3} | ${R4} | ${R3} | ${R2} | ${R4} | ${R1} |`,
          os: `!mf ${OSF} | ${OSD} | ${OSF} | ${OSF} | ${OSG} | ${OSD} | ${OSD} | ${OSG} |`,
          ls: `!mf 1:12 | 6,:12 | 1:12 | 1:12 | 2:12 | 6,:12 | 6,:12 | 2:12 |`,
          hns: `!mp ${F}:12 | ${Dm}:12 | ${F}:12 | ${F}:12 | ${Gs}:12 | ${Dm}:12 | ${Dm}:12 | !< ${Gs}:12 !f |`,
          dr: 'pB*7 pBE',
        },
        C: {
          hg: `!f 6:12~ | 5:6 3:6 | 6:12~ | 1':6 6:6 | 2':12~ | 1':6 6:6 | 5:6 3:6 | 6:12~ |`,
          gy: `!mf ${R1} | ${R3} | ${R1} | ${R2} | ${R3} | ${R2} | ${R4} | ${R1} |`,
          os: `!f ${OSD} | ${OSD} | ${OSD} | ${OSF} | ${OSG} | ${OSF} | ${OSC} | ${OSD} |`,
          ls: `!f 6,:12 | 6,:12 | 6,:12 | 1:12 | 2:12 | 1:12 | 5,:12 | 6,:12 |`,
          ti: `!f 6,:3 0:9 | 6,:3 0:9 | 6,:3 0:9 | 1:3 0:9 | 2:3 0:9 | 1:3 0:9 | !< 5,:3* 5,:3* 5,:3* 5,:3* | 6,:3* 6,:3* 6,:3* 6,:3* !ff |`,
          dr: 'pC1 pC1 pC2 pC3 pC1 pC1 pC2 pTE',
        },
        A2: {
          from: 'A',
          tp: `!ff ${THEME}`,
          pr: `!mf ${THEME}`,
          hns: `!f ${Dm}:12 | ${F}:12 | ${F}:12 | ${Dm}:12 | ${Dm}:12 | ${Gs}:12 | ${F}:12 | ${Dm}:12 |`,
          gy: `!mf ${R1} | ${R3} | ${R3} | ${R4} | ${R1} | ${R2} | ${R3} | ${R4} |`,
          dr: 'pT pT pT pA2 pT pT pT pTE',
        },
        brk: {
          os: `0:12 | 0:12 | !mf ${OSD} | !< ${OSD} !f |`,
          ti: `!f 6,:12 | 0:12 | 6,:12 | !< 6,:3* 6,:3* 6,:3* 6,:3* !ff |`,
          dr: 'pK1 pK2 pK1 pTE',
        },
      },
      form: ['intro', 'A', 'B', 'C', 'A2', 'brk'],
      loopFrom: 'A',
    });
  }

  // ======================================================================
  // 草原 · 战略地图「漠北」 1=A 五声（宫调，长调） 12/8 马步 ♪=204
  // 马头琴唱长调（urtyn duu：长音、八度跳进、拖腔），托布秀尔以马步节奏拨奏，喉音低吟作持续音；
  // B 段呼麦在 A 的泛音列上吹出口哨般的旋律，马头琴低声应答
  // 曲式：引子(2) ‖: A 马头琴(8) B 呼麦(8) A' 马头琴高八度(8) :‖  ≈ 7 + 85 秒
  // ======================================================================
  {
    const dA = '1+5', dE = '5,+2', dF = '6,+3';
    const pA = `1+5+3':12`, pE = `5,+2+5:12`, pF = `6,+3+6:12`;
    const MK_A = `1:3 5:6~ 6 5 3 | 5:9~ 3 2 1 | 2:3 3:3 5:3 6 1' 6 | 5:12~ | 1':6~ 6:2 5 6:3 | 5:3 3:3 2 3 2 1:3 | 6,:3 1:3 2:3 3 2 1 | 1:12~ |`;
    MU.add('map@steppe', {
      title: '漠北', key: 'A', bpm: 204, meter: 12, scale: '1 2 3 5 6', gain: 0.82,   // 各地图曲响度对齐到约 −21 dB
      accents: [1.08, 0.84, 0.92, 1.0, 0.84, 0.92, 1.04, 0.84, 0.92, 1.0, 0.84, 0.92],
      voices: {
        mk: { inst: 'morin', oct: -1, pan: -0.05 },
        ot: { inst: 'overtone', oct: 1, pan: 0.12, drone: '1,,' },
        kg: { inst: 'kargyraa', oct: -2, gain: 0.7 },
        db: { inst: 'dombra', oct: -1, pan: 0.3, gain: 0.85 },
        pad: { inst: 'strings', oct: -1, gain: 0.45 },
        bs: { inst: 'lowstr', oct: -2, gain: 0.7 },
      },
      kit: { S: { inst: 'shamandrum', art: 0 }, s: { inst: 'shamandrum', art: 1, pan: 0.2 }, H: { inst: 'hoof', pan: 0.25 } },
      pats: {
        walk: { _step: 1, H: 'o..o..o..o..' },
        walkS: { _step: 1, S: 'o...........', H: 'o..o..o..o..' },
        trot: { _step: 1, S: 'o.....o.....', H: 'x.ox.ox.ox.o' },
        trotC: { _step: 1, S: 'x.....o.....', s: '.........o..', H: 'x.ox.ox.ox.o' },
        trotE: { _step: 1, S: 'x.....x..x.x', s: '...o.....o..', H: 'x.ox.ox.ox.o' },
      },
      sections: {
        intro: {
          db: `!mp ${gal(dA)} | ${gal(dA)} |`,
          kg: `!pp 1+5:12 | 1+5:12 |`,
          dr: 'walkS walk',
        },
        A: {
          mk: `!mp ${MK_A}`,
          db: `!p ${gal(dA)} | ${gal(dA)} | ${gal(dE)} | ${gal(dE)} | ${gal(dF)} | ${gal(dA)} | ${gal(dF)} | ${gal(dA)} |`,
          kg: `!pp ${rep('1+5:12', 8)}`,
          pad: `!pp ${pA} | ${pA} | ${pE} | ${pE} | ${pF} | ${pA} | ${pF} | ${pA} |`,
          bs: `!p 1:12 | 1:12 | 5,:12 | 5,:12 | 6,:12 | 1:12 | 6,:12 | 1:12 |`,
          dr: 'walkS walk walk walk walkS walk walk walk',
        },
        B: {
          ot: `!mp 5,:6 1:6 | 2:3 3:3 2:3 1:3 | 5,:12 | 0:12 | 1:6 2:3 3:3 | 5:6 3:3 2:3 | 1:3 2:3 1:3 5,:3 | 1:12 |`,
          mk: `0:12 | 0:12 | 0:12 | 0:3 !mp 5:3 3 2 1:4 | 0:12 | 0:12 | 0:12 | 0:3 6,:3 5, 6, 1:4 |`,
          db: `!p ${gal(dA)} | ${gal(dA)} | ${gal(dE)} | ${gal(dA)} | ${gal(dA)} | ${gal(dF)} | ${gal(dE)} | ${gal(dA)} |`,
          kg: `!p ${rep('1+5:12', 8)}`,
          pad: `!pp ${pA} | 1+5+2':12 | ${pE} | ${pA} | ${pA} | ${pF} | ${pE} | ${pA} |`,
          bs: `!p 1:12 | 1:12 | 5,:12 | 1:12 | 1:12 | 6,:12 | 5,:12 | 1:12 |`,
          dr: 'trot*8',
        },
        A2: {
          from: 'A',
          mk: `!mf ${MK_A}`,
          oct: { mk: 1 },
          ot: `0:12 | !p 5,:12 | 0:12 | 5,:12 | 1:12 | 0:12 | 0:12 | 1:12 |`,
          db: `!mp ${gal(dA)} | ${gal(dA)} | ${gal(dE)} | ${gal(dE)} | ${gal(dF)} | ${gal(dA)} | ${gal(dF)} | ${gal(dA)} |`,
          pad: `!p ${pA} | ${pA} | ${pE} | ${pE} | !< ${pF} | ${pA} | ${pF} | ${pA} !mp |`,
          dr: 'trotC*7 trotE',
        },
      },
      form: ['intro', 'A', 'B', 'A2'],
      loopFrom: 'A',
    });
  }

  // ======================================================================
  // 草原 · 战场「控弦之士」 1=G 羽调五声（主音 E） 12/8 疾驰 ♪=384（附点四分 = 128）
  // 马蹄与萨满鼓的奔腾节奏，托布秀尔扫弦，马头琴奏主题，喉音低吟；B 段呼麦尖啸 + 圆号，
  // C 段托布秀尔快弹独奏，A' 全奏（马头琴高八度、合唱）
  // 曲式：引子(2) ‖: A(8) B(8) C(8) A'(8) 收(4) :‖  ≈ 4 + 68 秒
  // ======================================================================
  {
    const Em = '6,+3', G = '1+5', Am = '2+6', D = '5,+2';
    const OS = r => `${r} ${r} ${r} ${r}:3 ${r} ${r} ${r} ${r}:3`;
    const hEm = `6,+3+6`, hG = `1+5+1'`, hAm = `2+6+2'`, hD = `5,+2+5`, hC = `4,+1+4`;
    const MK_A = `6,:3 1:3 2:3 3:3 | 5:3 3:2 2 3:6 | 6:3 5:2 3 2:3 1:3 | 2:9~ 0:3 | 6,:3 1:3 2:3 3:3 | 5:3 6:2 1' 6:6 | 5:3 3:2 2 1:3 2:3 | 6,:9~ 0:3 |`;
    const DR1 = `6, 1 2 3 2 1 6, 1 2 3 5 3`, DR2 = `6 5 3 2 3 5 6 5 3 2 1 2`, DR3 = `3 5 6 1' 6 5 3 5 6 5 3 2`, DR4 = `1 2 3 2 1 6, 5, 6, 1 2 1 6,`;
    MU.add('battle@steppe', {
      title: '控弦之士', key: 'G', bpm: 384, meter: 12, scale: '6, 1 2 3 5', gain: 0.95,
      accents: [1.15, 0.82, 0.92, 1.05, 0.82, 0.92, 1.1, 0.82, 0.92, 1.05, 0.82, 0.92],
      voices: {
        mk: { inst: 'morin', oct: -1, pan: -0.08 },
        ot: { inst: 'overtone', oct: 1, pan: 0.15, drone: "6,,," },
        kg: { inst: 'kargyraa', oct: -2, gain: 0.8 },
        db: { inst: 'dombra', oct: -1, pan: 0.3 },
        os: { inst: 'stab', oct: -1 },
        ls: { inst: 'lowstr', oct: -2 },
        hns: { inst: 'horns', oct: -1, pan: -0.25, gain: 0.85 },
        ch: { inst: 'choir', oct: -1, gain: 0.6 },
        ti: { inst: 'timpani', oct: -2 },
      },
      kit: {
        W: { inst: 'wardrum', art: 0 }, w: { inst: 'wardrum', art: 1, pan: 0.2 },
        S: { inst: 'shamandrum', art: 0, pan: -0.1 }, s: { inst: 'shamandrum', art: 1, pan: 0.25 },
        H: { inst: 'hoof', pan: 0.3 }, C: { inst: 'bo', pan: -0.3 },
      },
      pats: {
        gl1: { _step: 1, H: 'x.ox.ox.ox.o', W: 'X...........' },
        gl2: { _step: 1, H: 'x.ox.ox.ox.o', W: 'X.....X.....', S: 'o..o..o..oxx' },
        gA: { _step: 1, W: 'X.....X.....', S: '...x.....x..', s: '.o..o..o..o.', H: 'x.ox.ox.ox.o' },
        gA2: { _step: 1, W: 'X.....X..X..', S: '...x.....xxx', s: '.o..o..o....', H: 'x.ox.ox.ox.o' },
        gB1: { _step: 1, W: 'X.....X.....', S: 'x..x..x..x..', H: 'x.ox.ox.ox.o', C: 'x...........' },
        gB: { _step: 1, W: 'X.....X.....', S: 'x..x..x..x..', H: 'x.ox.ox.ox.o' },
        gC: { _step: 1, W: 'X..X..X..X..', S: '.x..x..x..x.', H: 'xxoxxoxxoxxo' },
        gCE: { _step: 1, W: 'X..X..X..XXX', S: '.x..x..xxxxx', C: 'X...........' },
        gT: { _step: 1, W: 'X.....X..X..', S: 'x..x..x..x..', s: '.o..o..o..o.', H: 'x.ox.ox.ox.o' },
        gTE: { _step: 1, W: 'X..X..X..XXX', S: 'x..x..xxxxxx', C: 'X...........' },
        gK1: { _step: 1, W: 'X.....X.....', S: '...X.....X..', H: 'x.ox.ox.ox.o' },
        gK2: { _step: 1, W: 'X..X..X..X..', S: 'xxxxxxxxxxxx', C: '...........X' },
      },
      sections: {
        intro: {
          db: `!mf ${gal(Em)} | ${gal(Em)} |`,
          kg: `!mf 6,+3:12 | 6,+3:12 |`,
          ti: `!mf 6,:12 | !< 6,:3* 6,:3* 6,:3* 6,:3* !f |`,
          dr: 'gl1 gl2',
        },
        A: {
          mk: `!f ${MK_A}`,
          db: `!mf ${gal(Em)} | ${gal(Em)} | ${gal('4,+1')} | ${gal(Am)} | ${gal(Em)} | ${gal(G)} | ${gal(D)} | ${gal(Em)} |`,
          os: `!f ${OS('6,,')} | ${OS('6,,')} | ${OS('4,,')} | ${OS('2,')} | ${OS('6,,')} | ${OS('1,')} | ${OS('5,,')} | ${OS('6,,')} |`,
          ls: `!f 6,:12 | 6,:12 | 4,:12 | 2:12 | 6,:12 | 1:12 | 5,:12 | 6,:12 |`,
          kg: `!mp ${rep('6,+3:12', 8)}`,
          ti: `!f 6,:12 | 0:12 | 4,:6 4,:6 | 2:12 | 6,:12 | 0:12 | 5,:6 5,:3 5,:3 | 6,:12 |`,
          dr: 'gA gA gA gA2 gA gA gA gA2',
        },
        B: {
          ot: `!f 6:6 3:6 | 6:12 | 5:6 6:6 | 3:12 | 6:6 3:6 | 5:6 6:6 | 3:6 6,:6 | 6:12 |`,
          mk: `!mf 6,:6 5,:6 | 6,:12 | 1:6 2:6 | 6,:12 | 6,:6 5,:6 | 1:6 2:6 | 3:6 5,:6 | 6,:12 |`,
          db: `!mf ${gal(Em)} | ${gal(Em)} | ${gal(D)} | ${gal(Em)} | ${gal(Em)} | ${gal(D)} | ${gal(G)} | ${gal(Em)} |`,
          hns: `!mf ${hEm}:12 | ${hEm}:12 | ${hD}:12 | ${hEm}:12 | !< ${hEm}:12 | ${hD}:12 | ${hG}:12 | ${hEm}:12 !f |`,
          os: `!f ${OS('6,,')} | ${OS('6,,')} | ${OS('5,,')} | ${OS('6,,')} | ${OS('6,,')} | ${OS('5,,')} | ${OS('1,')} | ${OS('6,,')} |`,
          ls: `!f 6,:12 | 6,:12 | 5,:12 | 6,:12 | 6,:12 | 5,:12 | 1:12 | 6,:12 |`,
          kg: `!mf ${rep('6,+3:12', 8)}`,
          dr: 'gB1 gB gB gB gB1 gB gB gA2',
        },
        C: {
          db: `!f ${DR1} | ${DR2} | ${DR3} | ${DR4} | ${DR1} | ${DR2} | ${DR3} | 6,+3:3 6,+3:3 6,+3:6 |`,
          mk: `!mf 6:12~ | 5:12 | 1':12~ | 2:12 | 6:12~ | 5:12 | 3:12 | 6,:12 |`,
          os: `!mf ${OS('6,,')} | ${OS('5,,')} | ${OS('1,')} | ${OS('2,')} | ${OS('6,,')} | ${OS('5,,')} | ${OS('1,')} | ${OS('6,,')} |`,
          ls: `!mf 6,:12 | 5,:12 | 1:12 | 2:12 | 6,:12 | 5,:12 | 1:12 | 6,:12 |`,
          kg: `!mp 6,+3:12 | 5,+2:12 | 1+5:12 | 2+6:12 | 6,+3:12 | 5,+2:12 | 1+5:12 | 6,+3:12 |`,
          ti: `!mf 6,:3 0:9 | 5,:3 0:9 | 1:3 0:9 | 2:3 0:9 | 6,:3 0:9 | 5,:3 0:9 | !< 1:3* 1:3* 1:3* 1:3* | 6,:3* 6,:3* 6,:3* 6,:3* !ff |`,
          dr: 'gC gC gC gC gC gC gC gCE',
        },
        A2: {
          from: 'A',
          mk: `!ff ${MK_A}`,
          oct: { mk: 1 },
          ch: `!f ${hEm}:12 | ${hEm}:12 | ${hC}:12 | ${hAm}:12 | ${hEm}:12 | ${hG}:12 | ${hD}:12 | ${hEm}:12 |`,
          hns: `!f ${hEm}:12 | ${hEm}:12 | ${hC}:12 | ${hAm}:12 | ${hEm}:12 | ${hG}:12 | ${hD}:12 | ${hEm}:12 |`,
          ot: `0:12 | 0:12 | 0:12 | !mf 6:12 | 0:12 | 0:12 | 0:12 | 6:12 |`,
          dr: 'gT gT gT gA2 gT gT gT gTE',
        },
        brk: {
          kg: `!f 6,+3:3 0:9 | 6,+3:3 0:9 | 6,+3:3 0:3 6,+3:3 0:3 | 6,+3:12 |`,
          os: `0:12 | 0:12 | !mf ${OS('6,,')} | !< ${OS('6,,')} !f |`,
          dr: 'gK1 gK1 gK1 gK2',
        },
      },
      form: ['intro', 'A', 'B', 'C', 'A2', 'brk'],
      loopFrom: 'A',
    });
  }

  // ======================================================================
  // 林邑·扶南 · 战略地图「扶南」 1=D 斯连德罗音律（五音近于等分：0 240 480 720 960 音分） ♩=84
  // 甘美兰：萨隆奏骨干旋律，博南 mipil 加花，peking 双音，克农 / 肯普尔 / 大锣标示锣段结构；
  // B 段苏林笛与金德尔加入，C 段进入高音区（ngelik），D 段换“伊拉玛”：速度放慢到 ♩=64、
  // 博南与 peking 退出，金德尔与苏林笛围绕骨干音（seleh）加花，鼓手再把速度带回 ♩=82
  // 曲式：开头（buka，2） ‖: A(8) B(8) C(8) D(8) :‖  ≈ 6 + 95 秒
  // ======================================================================
  {
    const GA = cat(gongan(`3 2 3 1 | 3 2 1 6, | 2 1 2 6, | 3 5 3 2`), gongan(`6 5 3 2 | 5 3 2 1 | 3 2 1 6, | 1 2 1 6,`));
    const GC = cat(gongan(`5 6 1' 6 | 5 3 5 6 | 1' 6 5 3 | 2 3 5 6`), gongan(`1' 2' 1' 6 | 5 3 2 3 | 5 6 5 3 | 2 1 2 6,`));
    MU.add('map@seasia', {
      title: '扶南', key: 'D', bpm: 84, meter: 4, scale: '1 2 3 5 6', cents: { 2: 40, 3: 80, 5: 20, 6: 60 }, gain: 1.1,
      voices: {
        sr: { inst: 'saron', oct: 0, pan: -0.1 },
        pk: { inst: 'saron', oct: 1, pan: 0.3, gain: 0.45 },
        bn: { inst: 'bonang', oct: 1, pan: -0.3, gain: 0.6 },
        gd: { inst: 'gender', oct: 0, pan: 0.2, gain: 0.7 },
        kn: { inst: 'kenong', oct: 0, pan: 0.12 },
        kp: { inst: 'kempul', oct: -1, pan: -0.12 },
        gg: { inst: 'gongageng', oct: -2 },
        sl: { inst: 'suling', oct: 1, pan: 0.05 },
      },
      kit: { K: { inst: 'kendang', art: 0, pan: 0.05 }, t: { inst: 'kendang', art: 1, pan: 0.1 }, T: { inst: 'kendang', art: 2, pan: 0.05 } },
      pats: {
        kb1: { K: 'x.......x...x.x.', t: '....o.......o...' },
        kb2: { K: 'X...........X...', T: '........o.o.....' },
        kA: { K: 'o.......o.......', t: '....o.......o.o.' },
        kB: { K: 'o.....o.o.......', t: '..o.....o...o...', T: '....o.......o...' },
        kE: { K: 'o.......X...o...', t: '....o.o.....o.o.', T: '..o.......o.....' },
      },
      sections: {
        intro: {
          bn: `!mf 2_ 1_ 2_ 3_ 5_ 3_ 2_ 1_ | 2_ 1_ 2_ 6,_ 6,:2 |`,
          kn: `0:4 | !mf 0:3 6, |`,
          gg: `0:4 | !mf 0:3 6, |`,
          dr: 'kb1 kb2',
        },
        A: {
          sr: `!mf ${GA.sr}`, pk: `!mp ${GA.pk}`, bn: `!mp ${GA.bn}`,
          kn: `!mf ${GA.kn}`, kp: `!mf ${GA.kp}`, gg: `!f ${GA.gg}`,
          dr: 'kA kA kA kE kA kA kA kE',
        },
        B: {
          sr: `!mp ${GA.sr}`, bn: `!p ${GA.bn}`, gd: `!mp ${GA.gd}`,
          kn: `!mp ${GA.kn}`, kp: `!mp ${GA.kp}`, gg: `!f ${GA.gg}`,
          sl: `!mp 0:2 3 5 | 6:3 5 | 3 2 3:2 | 2~:4 ; | 6, 1 2:2 | 3:2 2 1 | 6,:2 1 2 | 6,~:4 |`,
          dr: 'kB kB kB kE kB kB kB kE',
        },
        C: {
          sr: `!mf ${GC.sr}`, pk: `!mp ${GC.pk}`, bn: `!mp ${GC.bn}`, gd: `!p ${GC.gd}`,
          kn: `!mf ${GC.kn}`, kp: `!mf ${GC.kp}`, gg: `!f ${GC.gg}`,
          sl: `!mf 6:2 1' 2' | 1':3 6 | 5 3 5 6 | 6~:4 ; | 2':2 1' 6 | 5:3 3 | 5 6 1' 6 | 6,~:4 |`,
          dr: 'kB kB kB kE kB kB kB kE',
        },
        D: {
          from: 'A', mute: ['pk', 'bn'], bpm: 64, bpmTo: 82, dyn: 0.85,
          gd: `!mp ${GA.gd}`,
          sl: `!p 0:2 3 1 | 2 1 2 6, | 1:2 2 6, | 5:2 3 2 | !mp 0 5 3 2 | 3:2 2 1 | 2 3 1 6, | 6,~:4 |`,
          dr: 'kA kA kA kE kB kB kB kE',
        },
      },
      form: ['intro', 'A', 'B', 'C', 'D'],
      loopFrom: 'A',
    });
  }

  // ======================================================================
  // 林邑·扶南 · 战场「象兵」 1=F 佩洛格音律（pelog bem：A Bb C E F，0 120 270 670 800 音分，主音 A） ♩=138
  // 快速的兰卡兰（lancaran）锣段，肯当鼓与战鼓驱动，弦乐顿弓与圆号的现代层；B 段苏林笛吹主题，
  // C 段进入高音区，A' 全奏，最后肯当鼓独奏后大锣收于主音
  // 曲式：引子(2) ‖: A(8) B(8) C(8) A'(8) 鼓(4) :‖  ≈ 3 + 63 秒
  // ======================================================================
  {
    const GA = cat(gongan(`3 4 3 5 | 4 3 7, 3 | 5 4 5 7 | 1' 7 5 3`), gongan(`7 1' 7 5 | 4 5 4 3 | 7, 3 4 5 | 4 3 7, 3`));
    const GC = cat(gongan(`1' 7 1' 3' | 1' 7 5 7 | 4' 3' 1' 7 | 5 4 5 3`), gongan(`5 7 1' 7 | 5 4 3 4 | 5 7 5 4 | 3 4 7, 3`));
    const OA = `3,_ 3,_ 3_ 3,_ 4_ 3,_ 5_ 4_`, OE = `7,,_ 7,,_ 7,_ 7,,_ 1_ 7,,_ 3_ 1_`, OC = `5,_ 5,_ 5_ 5,_ 7_ 5,_ 1'_ 7_`, OF = `1,_ 1,_ 1_ 1,_ 3_ 1,_ 4_ 3_`;
    const OSA = `${OA} | ${OA} | ${OC} | ${OA} | ${OE} | ${OA} | ${OE} | ${OA} |`, OSC = `${OF} | ${OF} | ${OA} | ${OC} | ${OC} | ${OA} | ${OC} | ${OA} |`;
    const LSA = `3:4 | 3:4 | 5,:4 | 3:4 | 7,:4 | 3:4 | 7,:4 | 3:4 |`, LSC = `1:4 | 1:4 | 3:4 | 5,:4 | 5,:4 | 3:4 | 5,:4 | 3:4 |`;
    const hA = `3+7`, hF = `1+5`, hC = `5,+3`, hE = `7,+3`;
    MU.add('battle@seasia', {
      title: '象兵', key: 'F', bpm: 138, meter: 4, scale: "3 4 5 7 1'", cents: { 4: 20, 5: -30, 7: -30 }, gain: 0.95,
      voices: {
        sr: { inst: 'saron', oct: 0, pan: -0.12 },
        dm: { inst: 'saron', oct: -1, pan: 0.1, gain: 0.8 },
        pk: { inst: 'saron', oct: 1, pan: 0.3, gain: 0.45 },
        bn: { inst: 'bonang', oct: 1, pan: -0.3, gain: 0.6 },
        kn: { inst: 'kenong', oct: 0, pan: 0.12 },
        kp: { inst: 'kempul', oct: -1, pan: -0.12 },
        gg: { inst: 'gongageng', oct: -3 },
        sl: { inst: 'suling', oct: 0, pan: 0.05 },
        os: { inst: 'stab', oct: -1, gain: 0.8 },
        ls: { inst: 'lowstr', oct: -2 },
        hns: { inst: 'horns', oct: -1, pan: -0.25, gain: 0.8 },
        tp: { inst: 'timpani', oct: -2 },
      },
      kit: {
        K: { inst: 'kendang', art: 0, pan: 0.05 }, t: { inst: 'kendang', art: 1, pan: 0.12 }, T: { inst: 'kendang', art: 2, pan: 0.05 },
        W: { inst: 'wardrum', art: 0 }, w: { inst: 'wardrum', art: 1, pan: 0.2 }, C: { inst: 'bo', art: 1, pan: -0.3 },
      },
      pats: {
        ki1: { K: 'X...X...X...X...', W: 'X...............', t: '..x...x...x...x.' },
        ki2: { K: 'X.X.X.X.XxxxXXXX', W: 'X.......X...X...', t: '.x.x.x.x........' },
        kA: { K: 'X.....x.X.x.....', t: '..x.x.....x.x.x.', T: '....o.......o...', W: 'X.......X.......' },
        kA2: { K: 'X.....x.X.x.x.x.', t: '..x.x.....x.....', W: 'X.......X...X...', C: '............x.x.' },
        kB: { K: 'X..x..x.X..x....', t: '..x...x...x.x.x.', W: 'X.......X.......', C: '....x.......x...' },
        kC: { K: 'X.x.x.x.X.x.x.x.', t: '.x.x.x.x.x.x.x.x', W: 'X...X...X...X...', C: '....x.......x...' },
        kCE: { K: 'X.x.x.x.XxxxXXXX', t: '.x.x.x.x........', W: 'X...X...X.X.XXXX', C: 'x...............' },
        kS1: { K: 'X..x..x.X..x..x.', t: '..x...x...x...x.', W: 'X...............' },
        kS2: { K: 'X.xxX.xxX.x.rrrr', W: 'X.......X...X...', C: 'x...x...x...x...' },
      },
      sections: {
        intro: {
          os: `0:4 | !mf !< ${OA} !f |`,
          tp: `!mf 3:4 | !< 3* 3* 3* 3* !f |`,
          gg: `0:4 | !f 0:3 3 |`,
          dr: 'ki1 ki2',
        },
        A: {
          sr: `!f ${GA.sr}`, dm: `!mf ${GA.sr}`, bn: `!mf ${GA.bn}`,
          kn: `!f ${GA.kn}`, kp: `!f ${GA.kp}`, gg: `!f ${GA.gg}`,
          os: `!f ${OSA}`, ls: `!f ${LSA}`,
          tp: `!f 3:4 | 0:4 | 5,:4 | 3:4 | 7,:4 | 0:4 | 7,:4 | 3_ 3_ 3 3 0 |`,
          dr: 'kA kA kA kA2 kA kA kA kA2',
        },
        B: {
          sl: `!f 3:2 5 7 | 1':3 7 | 5 4 5 7 | 3':4~ ; | 1':2 7 5 | 4:3 5 | 7, 3 4 5 | 3:4~ |`,
          sr: `!mf ${GA.sr}`, pk: `!mp ${GA.pk}`,
          kn: `!mf ${GA.kn}`, kp: `!mf ${GA.kp}`, gg: `!f ${GA.gg}`,
          hns: `!mp ${hA}:4 | ${hA}:4 | ${hC}:4 | ${hA}:4 | !< ${hE}:4 | ${hA}:4 | ${hE}:4 | ${hA}:4 !f |`,
          os: `!mf ${OSA}`, ls: `!mf ${LSA}`,
          dr: 'kB kB kB kA2 kB kB kB kA2',
        },
        C: {
          sr: `!f ${GC.sr}`, dm: `!mf ${GC.sr}`, pk: `!mf ${GC.pk}`, bn: `!mf ${GC.bn}`,
          oct: { pk: -1, bn: -1 },
          kn: `!f ${GC.kn}`, kp: `!f ${GC.kp}`, gg: `!f ${GC.gg}`,
          hns: `!mf ${hF}:4 | ${hF}:4 | ${hA}:4 | ${hC}:4 | !< ${hC}:4 | ${hA}:4 | ${hC}:4 | ${hA}:4 !ff |`,
          os: `!f ${OSC}`, ls: `!f ${LSC}`,
          tp: `!f 1:4 | 0:4 | 3:4 | 5,:4 | 5,:4 | 0:4 | !< 5,* 5,* 5,* 5,* | 3* 3* 3* 3* !ff |`,
          dr: 'kC kC kC kC kC kC kC kCE',
        },
        A2: {
          from: 'A',
          sl: `!ff 3:2 5 7 | 1':3 7 | 5 4 5 7 | 3':4~ ; | 1':2 7 5 | 4:3 5 | 7, 3 4 5 | 3:4~ |`,
          pk: `!mf ${GA.pk}`,
          hns: `!f ${hA}:4 | ${hA}:4 | ${hC}:4 | ${hA}:4 | ${hE}:4 | ${hA}:4 | ${hE}:4 | ${hA}:4 |`,
          dr: 'kC kC kC kA2 kC kC kC kCE',
        },
        brk: {
          gg: `0:4 | 0:4 | 0:4 | !ff 0:3 3 |`,
          kn: `0:4 | 0:4 | 0:4 | !f 0:3 3 |`,
          os: `0:4 | 0:4 | !mf ${OA} | !< ${OA} !f |`,
          dr: 'kS1 kS2 kS1 kS2',
        },
      },
      form: ['intro', 'A', 'B', 'C', 'A2', 'brk'],
      loopFrom: 'A',
    });
  }

  // ======================================================================
  // 贵霜 · 战略地图「犍陀罗」 1=D 拉格 Yaman（1 2 3 #4 5 6 7，傍晚的拉格） ♩=80 三拍子（teental，16 拍）
  // 坦布拉 Pa-Sa-Sa-Sa 持续音；西塔尔先作无节拍的 alap，然后奏 gat（sthayi），班苏里吹 antara（高音区），
  // C 段西塔尔快速 taan，A' 回到 sthayi。塔布拉奏 teental 的 theka（dha dhin dhin dha …）
  // 曲式：alap(4) ‖: A sthayi(8) B antara(8) C taan(8) A'(8) :‖  ≈ 12 + 96 秒
  // ======================================================================
  {
    const TN = `5, 1 1 1,`;
    const GAT = `7,_ 2_ 3 #4. 5_ | 5:2 #4_ 3_ 2 | 3_ #4_ 6 5 #4_ 3_ | 2_ 3_ 2 1:2 | 5_ 6_ 7 1' 2'_ 1'_ | 2'. 1'_ 7 6 | 5_ #4_ 3 2_ 3_ 2 | 1:3 0 |`;
    const T1 = `7,__ 2__ 3__ #4__ 5__ 6__ 7__ 1'__ 2'__ 1'__ 7__ 6__ 5__ #4__ 3__ 2__`,
      T2 = `3__ #4__ 5__ 6__ 5__ #4__ 3__ 2__ 3__ #4__ 6__ 5__ #4__ 3__ 2__ 1__`,
      T3 = `5__ 6__ 7__ 1'__ 2'__ 3'__ 2'__ 1'__ 7__ 6__ 5__ #4__ 3__ #4__ 5__ 6__`;
    const SA = `1+5+1':4`;
    MU.add('map@kushan', {
      title: '犍陀罗', key: 'D', bpm: 80, meter: 4, scale: '1 2 3 #4 5 6 7', gain: 1.25,
      voices: {
        si: { inst: 'sitar', oct: 0, pan: 0.15 },
        bn: { inst: 'bansuri', oct: 0, pan: -0.15 },
        tn: { inst: 'tanpura', oct: -1, pan: -0.05, gain: 0.8 },
        pad: { inst: 'strings', oct: -1, gain: 0.35 },
        bs: { inst: 'lowstr', oct: -2, gain: 0.5 },
      },
      kit: { T: { inst: 'dayan', note: '1', pan: 0.1 }, B: { inst: 'bayan', art: 0, pan: -0.1 }, b: { inst: 'bayan', art: 1, pan: -0.1 } },
      pats: {
        // dha dhin dhin dha | dha dhin dhin dha | dha tin tin ta | ta dhin dhin dha
        theka: { _step: 1, T: 'XxxXXxxXXooooxxX', B: 'XxxXXxxXX....xxX' },
        theka2: { _step: 0.5, T: 'X.xxx.X.X.xxx.X.X.o.o.o.o.xxx.X.', B: 'X.x.x.X.X.x.x.X.X.........x.x.X.', b: '..................o...o.........' },
      },
      sections: {
        alap: {
          si: `!mp 0 1/:3~ | 7,:2 2 3 | #4 3:2 2\\ | 1:3~ 0 |`,
          tn: `!mp ${TN} | ${TN} | ${TN} | ${TN} |`,
          pad: `!pp ${rep(SA, 4)}`,
          bs: `!pp ${rep('1:4', 4)}`,
        },
        A: {
          si: `!mf ${GAT}`,
          tn: `!mp ${rep(TN, 8)}`,
          pad: `!pp ${rep(SA, 8)}`,
          bs: `!p ${rep('1:4', 8)}`,
          dr: 'theka theka',
        },
        B: {
          bn: `!mf 3 5 7 1' | 1':2 2' 3' | 2' 1' 7 6 | 5:3 0 | 5 6 7 1' | 2' 3'_ 2'_ 1' 7 | 6 5 #4 3 | 2:2 1:2 |`,
          si: `0:4 | 0:4 | 0:4 | 0 !mp 5_ 6_ 7 1' | 0:4 | 0:4 | 0:4 | 0:4 |`,
          tn: `!mp ${rep(TN, 8)}`,
          pad: `!pp ${SA} | ${SA} | 1+5+3':4 | ${SA} | ${SA} | 1+5+3':4 | ${SA} | ${SA} |`,
          bs: `!p ${rep('1:4', 8)}`,
          dr: 'theka theka',
        },
        C: {
          si: `!mf ${T1} | ${T2} | ${T3} | 1':2 0:2 | ${T1} | ${T2} | ${T3} | 1':4~ |`,
          bn: `!mp 3:4~ | 2:4 ; | 7,:4~ | 1:4 ; | 3:4~ | 5:4 ; | 6:2 7:2 | 1':4~ |`,
          tn: `!mp ${rep(TN, 8)}`,
          pad: `!pp ${rep(SA, 8)}`,
          bs: `!p ${rep('1:4', 8)}`,
          dr: 'theka2 theka2',
        },
        A2: {
          from: 'A',
          bn: `!mp 7,:2 3 #4 | 5:2 3 2 | 3 #4 6 5 | 2:2 1:2 ; | 5 6 7 1' | 2':2 7 6 | 5 3 2 3 | 1:3 0 |`,
          dr: 'theka theka2',
        },
      },
      form: ['alap', 'A', 'B', 'C', 'A2'],
      loopFrom: 'A',
    });
  }

  // ======================================================================
  // 贵霜 · 战场「贵霜铁骑」 1=E 拉格 Bhairav（1 b2 3 4 5 b6 7，清晨的威严拉格） ♩=140 快速 teental
  // 西塔尔 jhala（主音与共鸣弦急拨）铺底，唢呐（代 shehnai）奏主题，弦乐顿弓与战鼓的现代层；
  // C 段西塔尔与塔布拉“问答”（sawal-jawab），最后以三次重复的 tihai 收束
  // 曲式：引子(4) ‖: A(8) B(8) C 问答(8) A'(8) tihai(4) :‖  ≈ 7 + 62 秒
  // ======================================================================
  {
    const OS1 = `1,_ 1,_ 1_ 1,_ b2_ 1,_ 5,_ 1,_`, OSF = `b2,_ b2,_ b2_ b2,_ 3_ b2,_ b6,_ b2,_`, OSA = `4,_ 4,_ 4_ 4,_ 5_ 4,_ 1_ 4,_`, OS5 = `5,_ 5,_ 5_ 5,_ b6_ 5,_ 3_ 5,_`;
    const JH = `1_ 1'_ 1'_ 1'_ 1_ 1'_ 5_ 1'_`;
    const THEME = `1_ 1_ b2 3 4 | 5:2 b6_ 5_ 4 | 3 4 b6 5 | 4_ 3_ b2 1:2 ; | 5_ 5_ b6 7 1' | b2':2 1'_ 7_ b6 | 5 4_ 3_ b2 3 | 1:3 0 |`;
    const hE = `1+3+5`, hF = `b2+4+b6`, hAm = `4+b6+1'`, hB = `5,+1+5`;
    const OSTH = `${OS1} | ${OS1} | ${OSA} | ${OSF} | ${OS1} | ${OSF} | ${OS1} | ${OS1} |`;
    const LSTH = `1:4 | 1:4 | 4:4 | b2:4 | 1:4 | b2:4 | 1:4 | 1:4 |`;
    const HTH = `${hE}:4 | ${hE}:4 | ${hAm}:4 | ${hF}:4 | ${hE}:4 | ${hF}:4 | ${hE}:4 | ${hE}:4 |`;
    const TIHAI = `5_ 4_ 3_ b2_ 1:2 | 0:2 5_ 4_ 3_ b2_ | 1:2 0:2 | 5_ 4_ 3_ b2_ 1:2 |`;
    MU.add('battle@kushan', {
      title: '贵霜铁骑', key: 'E', bpm: 140, meter: 4, scale: '1 b2 3 4 5 b6 7', gain: 0.95,
      voices: {
        sh: { inst: 'suona', oct: 0, pan: 0.08, gain: 0.85 },
        si: { inst: 'sitar', oct: 0, pan: -0.2 },
        tn: { inst: 'tanpura', oct: -1, pan: 0.1, gain: 0.7 },
        os: { inst: 'stab', oct: -1 },
        ls: { inst: 'lowstr', oct: -2 },
        hns: { inst: 'horns', oct: -1, pan: -0.25, gain: 0.85 },
        ch: { inst: 'choir', oct: -1, gain: 0.6 },
        tp: { inst: 'timpani', oct: -2 },
      },
      kit: {
        T: { inst: 'dayan', note: '1', pan: 0.12 }, B: { inst: 'bayan', art: 0, pan: -0.08 }, b: { inst: 'bayan', art: 1, pan: -0.08 },
        W: { inst: 'wardrum', art: 0 }, w: { inst: 'wardrum', art: 1, pan: 0.2 }, c: { inst: 'crotala', pan: 0.35 }, C: { inst: 'bo', pan: -0.3 },
      },
      pats: {
        ti1: { _step: 0.5, T: 'X...x...', B: 'X.......' },
        ti2: { _step: 0.5, T: 'X.x.X.x.', B: 'X...X...', W: 'X.......' },
        ti3: { _step: 0.5, T: 'XxxxXXXX', B: 'X...XXXX', W: 'X...X.X.', C: '.......X' },
        tA: { _step: 0.5, T: 'X.x.x.X.X.x.x.X.X.o.o.o.x.x.x.X.', B: 'X.x.x.X.X.x.x.X.X.........x.x.X.',
          W: 'X.......X.......X.......X.......', c: '....x.......x.......x.......x...' },
        tAE: { _step: 0.5, T: 'X.x.x.X.X.x.x.X.X.o.o.o.xxxxXXXX', B: 'X.x.x.X.X.x.x.X.X.........x.xXXX',
          W: 'X.......X.......X.......X...X.XX', C: '...............................X' },
        tH: { _step: 0.5, T: 'X.x.x.X.X.x.x.X.', B: 'X.x.x.X.X.x.x.X.', W: 'X.......X.......' },
        tS1: { _step: 0.5, T: 'X.xxX.xxXxXxX.x.', B: 'X...X...X...X...', b: '..o...o.........' },
        tS3: { _step: 0.5, T: 'X.xxX.xxXxXxXXXX', B: 'X...X...X.X.XXXX', W: 'X.......X...X.X.', C: '...............X' },
      },
      sections: {
        intro: {
          si: `!mp ${JH} | ${JH} | !< ${JH} | ${JH} !f |`,
          tn: `!mp ${rep('5,:2 1:2', 4)}`,
          ls: `!mp ${rep('1:4', 4)}`,
          tp: `0:4 | 0:4 | !mf 1:4 | !< 1* 1* 1* 1* !f |`,
          dr: 'ti1 ti1 ti2 ti3',
        },
        A: {
          sh: `!f ${THEME}`,
          si: `!mp ${rep(JH, 8)}`,
          os: `!f ${OSTH}`, ls: `!f ${LSTH}`,
          tn: `!mp ${rep('5,:2 1:2', 8)}`,
          tp: `!f 1:4 | 0:4 | 4:4 | b2:4 | 1:4 | b2:4 | 1:2 1_ 1_ 1 | 1:4 |`,
          dr: 'tA tAE',
        },
        B: {
          si: `!f 1_ 1_ b2 3 4 | 5_ b6_ 5_ 4_ 3 b2 | 1_ 3_ 4_ 5_ b6_ 7_ 1'_ b2'_ | 1':3 0 | 1'_ 7_ b6_ 5_ 4_ 3_ b2_ 1_ | 3_ 4_ 5_ b6_ 5_ 4_ 3_ b2_ | 1_ b2_ 3_ 4_ 5:2 | 5:3 0 |`,
          hns: `!mf ${hE}:4 | ${hE}:4 | ${hE}:4 | ${hE}:4 | !< ${hF}:4 | ${hE}:4 | ${hE}:4 | ${hB}:4 !f |`,
          os: `!f ${OS1} | ${OS1} | ${OS1} | ${OS1} | ${OSF} | ${OS1} | ${OS1} | ${OS5} |`,
          ls: `!f 1:4 | 1:4 | 1:4 | 1:4 | b2:4 | 1:4 | 1:4 | 5,:4 |`,
          tn: `!mp ${rep('5,:2 1:2', 8)}`,
          dr: 'tA tAE',
        },
        C: {
          si: `!f 5_ b6_ 7_ 1'_ b2'_ 1'_ 7_ b6_ | 5_ 4_ 3_ b2_ 1:2 | 0:4 | 0:4 | 1'_ b2'_ 3'_ 4'_ 3'_ b2'_ 1'_ 7_ | b6_ 5_ 4_ 3_ b2 1 | 0:4 | 0:4 |`,
          os: `!mf ${OS1} | ${OS1} | 1,:4 | 1,:4 | ${OS1} | ${OS1} | 1,:4 | !< 1,:4 !f |`,
          ls: `!mf ${rep('1:4', 8)}`,
          tn: `!mp ${rep('5,:2 1:2', 8)}`,
          dr: 'tH tS1 tH tS3',
        },
        A2: {
          from: 'A',
          sh: `!ff ${THEME}`,
          si: `!f ${THEME}`,
          hns: `!f ${HTH}`,
          ch: `!mf ${HTH}`,
          dr: 'tA tAE',
        },
        brk: {
          si: `!f ${TIHAI}`,
          sh: `!f ${TIHAI}`,
          os: `!f ${rep(OS1, 4)}`,
          ls: `!f ${rep('1:4', 4)}`,
          tp: `!f 1:2 0:2 | 0:4 | 1:2 0:2 | !< 1* 1* 1* 1* !ff |`,
          dr: 'tS1 tS3',
        },
      },
      form: ['intro', 'A', 'B', 'C', 'A2', 'brk'],
      loopFrom: 'A',
    });
  }

  // ======================================================================
  // 安息 · 战略地图「泰西封」 1=F 达斯特加 Shur（主音 D：D E-koron F G A Bb C，E 低 1/4 音） 6/8 ♪=168
  // 奈伊笛吹出 Shur 的哀愁旋律（经由 E-koron 回落到 D），桑图尔分解和弦与轮音，B 段卡曼恰登高收于 G，
  // C 段桑图尔“四槌”（chahar-mezrab）快奏，D 段无鼓：卡曼恰在高音区（Shahnaz）自由吟唱后经 E-koron 回落，
  // 奈伊以四小节低声应答（12 小节 = 8 + 4），A' 奈伊与卡曼恰齐奏
  // 曲式：引子(2) ‖: A(8) B(8) C(8) D(12) A'(8) :‖  ≈ 4 + 94 秒
  // ======================================================================
  {
    const NY_A = `6,:3 7, 1 2 | 3:2 2 1:2 7, | 1:2 2 3:2 4 | 3:6~ ; | 4:2 3 2:2 1 | 2:3 1 7, 1 | 7,:2 1 7,:2 6, | 6,:6~ |`;
    const sDm = `6, 3 6 1' 6 3`, sF = `1 3 5 1' 5 3`, sGm = `2 4 6 2' 6 4`, sC = `5, 2 5 1' 5 2`;
    const Dm = `6,+3+6:6`, F = `1+3+1':6`, Gm = `2+4+6:6`, C = `5,+2+5:6`;
    const S1 = `6,_ 3_ 6_ 3_ 7_ 3_ 1'_ 3_ 7_ 3_ 6_ 3_`, S2 = `1'_ 3_ 2'_ 3_ 1'_ 3_ 7_ 3_ 6_ 3_ 5_ 3_`,
      S3 = `4_ 3_ 2_ 1_ 2_ 3_ 4_ 5_ 6_ 5_ 4_ 3_`, S4 = `2_ 1_ 7,_ 1_ 2_ 3_ 2_ 1_ 7,_ 6,_ 7,_ 1_`;
    MU.add('map@persia', {
      title: '泰西封', key: 'F', bpm: 168, meter: 6, scale: '1 2 3 4 5 6 7', cents: { 7: -50 }, gain: 1.05,
      accents: [1.08, 0.9, 0.95, 1.0, 0.9, 0.95],
      voices: {
        ny: { inst: 'ney', oct: 0, pan: -0.08 },
        km: { inst: 'kamancheh', oct: 0, pan: 0.2 },
        st: { inst: 'santur', oct: 0, pan: -0.25 },
        pad: { inst: 'strings', oct: -1, gain: 0.4 },
        bs: { inst: 'lowstr', oct: -2, gain: 0.6 },
      },
      kit: {
        Z: { inst: 'darbuka', art: 0, pan: 0.1 }, z: { inst: 'darbuka', art: 1, pan: 0.15 }, k: { inst: 'darbuka', art: 2, pan: 0.15 },
        F: { inst: 'daf', art: 0, pan: -0.15 }, f: { inst: 'daf', art: 1, pan: -0.15 },
      },
      pats: {
        tmbI: { _step: 0.5, F: 'o...........', z: '......o.o.oo' },
        tmb: { _step: 0.5, Z: 'X.....x.....', z: '....x.....x.', k: '..o.......o.' },
        tmbE: { _step: 0.5, Z: 'X.....x.x...', z: '....x.....xx', F: 'o...........' },
        tmbC: { _step: 0.5, Z: 'X.....x.....', z: '..x.x...x.x.', F: 'o.....o.....', f: '...o.....o..' },
      },
      sections: {
        intro: {
          st: `!mp 6,+3:6* | 6,+3:6* |`,
          pad: `!pp ${Dm} | ${Dm} |`,
          bs: `!pp 6,:6 | 6,:6 |`,
          dr: '_ tmbI',
        },
        A: {
          ny: `!mp ${NY_A}`,
          st: `!p ${sDm} | ${sDm} | ${sF} | ${sF} | ${sGm} | ${sGm} | ${sDm} | 6,:6* |`,
          pad: `!pp ${Dm} | ${Dm} | ${F} | ${F} | ${Gm} | ${Gm} | ${Dm} | ${Dm} |`,
          bs: `!p 6,:6 | 6,:6 | 1:6 | 1:6 | 2:6 | 2:6 | 6,:6 | 6,:6 |`,
          dr: 'tmb*7 tmbE',
        },
        B: {
          km: `!mf 3:3 4 5 6 | 6:2 5 4:2 3 | 4:2 5 6:2 7 | 6:6~ | 5:2 4 3:2 2 | 3:3 2 1 2 | 2:2 1 7,:2 1 | 2:6~ |`,
          st: `!p ${sDm} | ${sGm} | ${sGm} | ${sDm} | ${sC} | ${sF} | ${sC} | 2+6:6* |`,
          pad: `!p ${Dm} | ${Gm} | ${Gm} | ${Dm} | ${C} | ${F} | ${C} | ${Gm} |`,
          bs: `!p 6,:6 | 2:6 | 2:6 | 6,:6 | 5,:6 | 1:6 | 5,:6 | 2:6 |`,
          dr: 'tmb*7 tmbE',
        },
        C: {
          st: `!mf ${S1} | ${S1} | ${S2} | ${S3} | ${S1} | ${S2} | ${S4} | 6,+3:6* |`,
          ny: `!p 0:6 | 6:6~ | 0:6 | 3:6~ | 0:6 | 4:3 3:3 | 2:3 1:3 | 6,:6~ |`,
          pad: `!pp ${Dm} | ${Dm} | ${Dm} | ${F} | ${Dm} | ${Dm} | ${Gm} | ${Dm} |`,
          bs: `!p 6,:6 | 6,:6 | 6,:6 | 1:6 | 6,:6 | 6,:6 | 2:6 | 6,:6 |`,
          dr: 'tmbC*7 tmbE',
        },
        D: {
          km: `!mp 6:6~ | 5:2 6 5:2 4 | 3:3 4 3 2 | 3:6~ | !< 2:2 3 2:2 1 | 2:3 1 7, 1 !mf | !> 7,:2 1 7,:2 6, | 6,:6~ !p |
               0:6 | 0:6 | 0:6 | 0:6 |`,
          ny: `0:6 | 0:6 | 0:6 | 0:6 | 0:6 | 0:6 | 0:6 | 0:6 |
               !mp 3:3 2 1 7, | 1:2 2 1:2 7, | 7,:3 1 7, 6, | 6,:6~ |`,
          st: `!p 6,+3:6* | 5,+2:6* | 6,+3:6* | 6,+3:6* | 2+6:6* | 2+6:6* | 6,+3:6* | 6,+3:6* | !pp 6,+3:6* | 2+6:6* | 6,+3:6* | 6,+3:6* |`,
          pad: `!pp ${Dm} | ${C} | ${Dm} | ${Dm} | ${Gm} | ${Gm} | ${Dm} | ${Dm} | ${Dm} | ${Gm} | ${Dm} | ${Dm} |`,
          bs: `!pp 6,:6 | 5,:6 | 6,:6 | 6,:6 | 2:6 | 2:6 | 6,:6 | 6,:6 | 6,:6 | 2:6 | 6,:6 | 6,:6 |`,
        },
        A2: {
          from: 'A',
          ny: `!mf ${NY_A}`,
          km: `!mp 6,:6 | 3:6 | 1:6 | 3:6 | 4:6 | 2:6 | 7,:3 6,:3 | 6,:6 |`,
          st: `!mp ${sDm} | ${sDm} | ${sF} | ${sF} | ${sGm} | ${sGm} | ${sDm} | 6,:6* |`,
          pad: `!p ${Dm} | ${Dm} | ${F} | ${F} | ${Gm} | ${Gm} | ${Dm} | ${Dm} |`,
          dr: 'tmbC*7 tmbE',
        },
      },
      form: ['intro', 'A', 'B', 'C', 'D', 'A2'],
      loopFrom: 'A',
    });
  }

  // ======================================================================
  // 安息 · 战场「安息箭雨」 1=C 达斯特加 Chahargah（C D-koron E F G A-koron B：两个增二度式的音程） ♩=132
  // 号角（karnay）长鸣、祖尔纳（sorna）吹主题，鼓（dohol）、达布卡与达夫；B 段卡曼恰与桑图尔轮音，
  // C 段号角、合唱与桑图尔急奏，A' 全奏
  // 曲式：引子(4) ‖: A(8) B(8) C(8) A'(8) 鼓(4) :‖  ≈ 7 + 65 秒
  // ======================================================================
  {
    const OC = `1,_ 1,_ 1_ 1,_ b2_ 1,_ 7,,_ 1,_`, ODb = `b2,_ b2,_ b2_ b2,_ 3_ b2,_ 1_ b2,_`, OF = `4,_ 4,_ 4_ 4,_ b6_ 4,_ 3_ 4,_`, OG = `5,,_ 5,,_ 5,_ 5,,_ b6,_ 5,,_ 7,,_ 5,,_`;
    const THEME = `5, b6, 7, 1 | b2 3:2 b2 | 1 7, b6, 7, | 1~:3 0 | 3 4 5 b6 | 7 1':2 7 | b6 5 4 3 | b2:2 1:2 |`;
    const hC = `1+3+5`, hDb = `b2+4+b6`, hFm = `4+b6+1'`, hG = `5,+7,+b2`;
    const SR1 = `1__ b2__ 3__ 4__ 5__ 4__ 3__ b2__ 1__ b2__ 3__ 4__ 5__ b6__ 7__ 1'__`,
      SR2 = `1'__ 7__ b6__ 5__ 4__ 3__ b2__ 1__ 7,__ 1__ b2__ 3__ 4__ 3__ b2__ 1__`,
      SR3 = `5__ b6__ 7__ 1'__ b2'__ 1'__ 7__ b6__ 5__ 4__ 3__ 4__ 5__ b6__ 5__ 4__`;
    MU.add('battle@persia', {
      title: '安息箭雨', key: 'C', bpm: 132, meter: 4, scale: '1 b2 3 4 5 b6 7', cents: { b2: 50, b6: 50, 3: -15, 7: -15 }, gain: 0.95,
      voices: {
        zn: { inst: 'zurna', oct: 1, pan: 0.08, gain: 0.85 },
        km: { inst: 'kamancheh', oct: 0, pan: -0.15 },
        st: { inst: 'santur', oct: 0, pan: 0.28 },
        kr: { inst: 'cornu', oct: -1, pan: -0.1, gain: 0.8 },
        os: { inst: 'stab', oct: -1 },
        ls: { inst: 'lowstr', oct: -2 },
        hns: { inst: 'horns', oct: -1, pan: -0.25, gain: 0.85 },
        ch: { inst: 'choir', oct: -1, gain: 0.6 },
        tp: { inst: 'timpani', oct: -2 },
      },
      kit: {
        N: { inst: 'wardrum', art: 0 }, n: { inst: 'wardrum', art: 1, pan: 0.2 },
        Z: { inst: 'darbuka', art: 0, pan: 0.12 }, z: { inst: 'darbuka', art: 1, pan: 0.15 },
        F: { inst: 'daf', art: 0, pan: -0.15 }, f: { inst: 'daf', art: 1, pan: -0.15 }, C: { inst: 'bo', pan: -0.3 },
      },
      pats: {
        ni1: { N: 'X.......X.......', F: 'x...............' },
        ni2: { N: 'X.......X...X...', Z: '....x.......x...', F: 'x.......x.......' },
        ni3: { N: 'X...X...X.X.XXXX', Z: 'x.x.x.x.xxxxxxxx', C: 'X...............' },
        nA: { N: 'X.....X.X.......', n: '....x.......x...', Z: 'X.x...x.X.x...x.', z: '..x.x.....x.x...', F: 'x.......x.......' },
        nAE: { N: 'X.....X.X...X.X.', n: '....x...........', Z: 'X.x...x.X.xxxxxx', F: 'x.......x.......', C: '..............x.' },
        nB: { N: 'X.......X.......', Z: 'X..x..x.X..x..x.', z: '..x...x...x...x.', F: 'x...x...x...x...' },
        nC1: { N: 'X..X..X.X..X..X.', n: '....x.......x...', F: 'x.x.x.x.x.x.x.x.', C: 'x...............' },
        nC: { N: 'X..X..X.X..X..X.', n: '....x.......x...', F: 'x.x.x.x.x.x.x.x.' },
        nCE: { N: 'X..X..X.X.X.XXXX', F: 'x.x.x.x.xxxxxxxx', C: '...............X' },
      },
      sections: {
        intro: {
          kr: `!f 1:4~ | 0:4 | 1:4~ | 0:4 |`,
          os: `0:4 | 0:4 | !mf ${OC} | !< ${OC} !f |`,
          tp: `!f 1:4 | 0:4 | 1:4 | !< 1* 1* 1* 1* !ff |`,
          dr: 'ni1 ni1 ni2 ni3',
        },
        A: {
          zn: `!f ${THEME}`,
          os: `!f ${OC} | ${OC} | ${OF} | ${OC} | ${OC} | ${OG} | ${OF} | ${OC} |`,
          ls: `!f 1:4 | 1:4 | 4:4 | 1:4 | 1:4 | 5:4 | 4:4 | 1:4 |`,
          tp: `!f 1:4 | 0:4 | 4:4 | 1:2 1_ 1_ 1 | 1:4 | 5:4 | 4:4 | 1_ 1_ 1 1 0 |`,
          dr: 'nA nA nA nAE nA nA nA nAE',
        },
        B: {
          km: `!f 5 b6 7 1' | b2' 1' 7 b6 | 5:2 4 3 | 4:3 0 | 5 b6 7 1' | 3' b2':2 1' | 7 b6 5 4 | 5:3 0 |`,
          st: `!mf 1+5:4* | 4+1':4* | 1+5:4* | 4+1':4* | 1+5:4* | 1+5:4* | 4+1':4* | 5,+7,:4* |`,
          hns: `!mp ${hC}:4 | ${hFm}:4 | ${hC}:4 | ${hFm}:4 | !< ${hC}:4 | ${hC}:4 | ${hFm}:4 | ${hG}:4 !f |`,
          os: `!f ${OC} | ${OF} | ${OC} | ${OF} | ${OC} | ${OC} | ${OF} | ${OG} |`,
          ls: `!f 1:4 | 4:4 | 1:4 | 4:4 | 1:4 | 1:4 | 4:4 | 5:4 |`,
          dr: 'nB nB nB nAE nB nB nB nAE',
        },
        C: {
          st: `!f ${SR1} | ${SR2} | ${SR3} | ${SR2} | ${SR1} | ${SR3} | ${SR1} | 1+5:4* |`,
          kr: `!f 1:4~ | 0:4 | 5,:4~ | 0:4 | 1:4~ | 0:4 | 5,:2 1:2 | 1:4 |`,
          ch: `!mf ${hC}:4 | ${hDb}:4 | ${hC}:4 | ${hG}:4 | !< ${hC}:4 | ${hFm}:4 | ${hG}:4 | ${hC}:4 !f |`,
          os: `!f ${OC} | ${ODb} | ${OC} | ${OG} | ${OC} | ${OF} | ${OG} | ${OC} |`,
          ls: `!f 1:4 | b2:4 | 1:4 | 5:4 | 1:4 | 4:4 | 5:4 | 1:4 |`,
          tp: `!f 1:4 | b2:4 | 1:4 | 5:4 | 1:4 | 4:4 | !< 5* 5* 5* 5* | 1* 1* 1* 1* !ff |`,
          dr: 'nC1 nC nC nC nC1 nC nC nCE',
        },
        A2: {
          from: 'A',
          zn: `!ff ${THEME}`,
          km: `!f ${THEME}`,
          hns: `!f ${hC}:4 | ${hC}:4 | ${hFm}:4 | ${hC}:4 | ${hC}:4 | ${hG}:4 | ${hFm}:4 | ${hDb}:2 ${hC}:2 |`,
          ch: `!f ${hC}:4 | ${hC}:4 | ${hFm}:4 | ${hC}:4 | ${hC}:4 | ${hG}:4 | ${hFm}:4 | ${hDb}:2 ${hC}:2 |`,
          dr: 'nC1 nA nA nAE nC1 nA nA nAE',
        },
        brk: {
          kr: `!f 1:4~ | 0:4 | 5,:2 1:2 | 1:3 0 |`,
          os: `0:4 | 0:4 | !mf ${OC} | !< ${OC} !f |`,
          dr: 'nC1 nC nC nCE',
        },
      },
      form: ['intro', 'A', 'B', 'C', 'A2', 'brk'],
      loopFrom: 'A',
    });
  }

  // ======================================================================
  // 阿拉伯 · 战略地图「帕尔米拉」 1=C 木卡姆 Rast（C D E-半降 F G A B-半降，中立三度 / 七度） ♩=96 Maqsum 节奏
  // 乌德琴即兴（taqsim）开场；A 奈伊与乌德异音齐奏 Rast 主题，B 段转到 D 上的 Bayati（卡曼恰），
  // C 段卡龙琴快奏，A' 全体
  // 曲式：taqsim(4) ‖: A(8) B(8) C(8) A'(8) :‖  ≈ 10 + 80 秒
  // ======================================================================
  {
    const NY_A = `1:2 2 3 | 4 5 4_ 3_ 2 | 3 4 5 6 | 5:3 0 | 6 7 1' 2' | 1'. 7_ 6 5 | 4 3 2. 3_ | 1:3 0 |`;
    const P15 = `1+5:4`, P26 = `2+6:4`, P41 = `4,+1:4`, P52 = `5,+2:4`;
    const Q1 = `1_ 2_ 3_ 4_ 5_ 4_ 3_ 2_`, Q2 = `3_ 4_ 5_ 6_ 7_ 6_ 5_ 4_`, Q3 = `5_ 6_ 7_ 1'_ 2'_ 1'_ 7_ 6_`, Q4 = `5_ 4_ 3_ 2_ 1:2`;
    MU.add('map@arab', {
      title: '帕尔米拉', key: 'C', bpm: 96, meter: 4, scale: '1 2 3 4 5 6 7', cents: { 3: -50, 7: -50 }, gain: 1.05,
      voices: {
        ud: { inst: 'oud', oct: -1, pan: -0.2 },
        ny: { inst: 'ney', oct: 0, pan: 0.05 },
        qn: { inst: 'qanun', oct: 0, pan: 0.28 },
        km: { inst: 'kamancheh', oct: 0, pan: 0.15 },
        pad: { inst: 'strings', oct: -1, gain: 0.35 },
        bs: { inst: 'lowstr', oct: -2, gain: 0.6 },
      },
      kit: {
        d: { inst: 'darbuka', art: 0, pan: 0.1 }, t: { inst: 'darbuka', art: 1, pan: 0.15 }, k: { inst: 'darbuka', art: 2, pan: 0.15 },
        R: { inst: 'daf', art: 1, pan: -0.2 }, F: { inst: 'frame', art: 0, pan: -0.1 },
      },
      pats: {
        // Maqsum：DUM tek . tek DUM . tek .
        mq: { d: 'X.......X.......', t: '..x...x.....x...', k: '.....o.......o..' },
        mqE: { d: 'X.......X...X.X.', t: '..x...x.....x.xx', k: '.....o..........' },
        mq2: { d: 'X.......X.......', t: '..x...x.....x...', k: '.o.o.o...o.o.o.o', R: 'x...x...x...x...' },
        mqC: { d: 'X..X..X.X.......', t: '..x...x.x.xx.x..', R: 'x.x.x.x.x.x.x.x.' },
        mqT: { d: 'X.......X.......', t: '..x...x.....x...', k: '.o.o.o...o.o.o.o', R: 'x.x.x.x.x.x.x.x.', F: 'x...............' },
      },
      sections: {
        taqsim: {
          ud: `!mf 1:2~ 0 5,/ | 1 2 3. 2_ | 3* 4 5 4_ 3_ | 2:2 1:2~ |`,
          pad: `!pp ${rep(P15, 4)}`,
          bs: `!pp ${rep('1:4', 4)}`,
        },
        A: {
          ny: `!mp ${NY_A}`,
          ud: `!mp ${NY_A}`,
          qn: `0:4 | 0:4 | 0:4 | 0 !mp 5_ 6_ 7_ 1'_ 2' | 0:4 | 0:4 | 0:4 | 0 3_ 2_ 1 0 |`,
          pad: `!pp ${P15} | ${P15} | ${P15} | ${P52} | ${P41} | ${P15} | ${P52} | ${P15} |`,
          bs: `!p 1:4 | 1:4 | 1:4 | 5:4 | 4:4 | 1:4 | 5:4 | 1:4 |`,
          dr: 'mq*7 mqE',
        },
        B: {
          km: `!mf 2:2 3 4 | 5 4 3 2 | 3 4_ 3_ 2 1 | 2:3 0 | 5 6 b7 6 | 5:2 4 3 | 2 3 4 3_ 2_ | 2:3 0 |`,
          qn: `0:4 | 0:4 | 0:4 | !mp 2':2* 0:2 | 0:4 | 0:4 | 0:4 | 2':2* 0:2 |`,
          ud: `!mp 2:2 2 6, | 2:2 2 5, | 1:2 1 5, | 2:2 2 6, | 5,:2 5, 2 | 2:2 2 6, | 1:2 1 5, | 2:2 2 0 |`,
          pad: `!pp ${P26} | ${P26} | ${P26} | ${P26} | ${P52} | ${P26} | ${P26} | ${P26} |`,
          bs: `!p 2:4 | 2:4 | 2:4 | 2:4 | 5:4 | 2:4 | 2:4 | 2:4 |`,
          dr: 'mq2*7 mqE',
        },
        C: {
          qn: `!mf ${Q1} | ${Q2} | ${Q3} | 1':2* 0:2 | ${Q3} | ${Q2} | ${Q1} | ${Q4} |`,
          ny: `!mp 5:4~ | 0:4 | 1':4~ | 0:4 | 2':4~ | 0:4 | 5:4 | 1:3 0 |`,
          ud: `!mp 1:2 1 5, | 1:2 1 5, | 1:2 1 5, | 1:2 1 5, | 5,:2 5, 2 | 1:2 1 5, | 1:2 1 5, | 1:2 0:2 |`,
          pad: `!pp ${P15} | ${P15} | ${P15} | ${P15} | ${P52} | ${P15} | ${P15} | ${P15} |`,
          bs: `!p 1:4 | 1:4 | 1:4 | 1:4 | 5:4 | 1:4 | 1:4 | 1:4 |`,
          dr: 'mqC*7 mqE',
        },
        A2: {
          from: 'A',
          ny: `!mf ${NY_A}`,
          km: `!mp ${NY_A}`,
          qn: `!mp 1+5:2* 0:2 | 0:4 | 1+5:2* 0:2 | 0 5_ 6_ 7_ 1'_ 2' | 4+1':2* 0:2 | 1+5:2* 0:2 | 0:4 | 0 3_ 2_ 1 0 |`,
          dr: 'mqT*7 mqE',
        },
      },
      form: ['taqsim', 'A', 'B', 'C', 'A2'],
      loopFrom: 'A',
    });
  }

  // ======================================================================
  // 阿拉伯 · 战场「沙漠铁骑」 1=D 木卡姆 Hijaz（1 b2 3 4 5 b6 b7：Eb–F# 增二度） ♩=138 Saidi 节奏
  // 卡曼恰（代拉巴卜 / 小提琴组）奏主题，乌德与卡龙琴齐奏刚劲的 riff，A' 祖尔纳（mizmar）领奏，
  // C 段达布卡鼓段、圆号与合唱
  // 曲式：引子(4) ‖: A(8) B riff(8) A'(8) C 鼓段(8) 收(4) :‖  ≈ 7 + 63 秒
  // ======================================================================
  {
    const THEME = `1 b2 3:2 | 4 3 b2 1 | b2 3 4 5 | 5~:3 0 | b6 5 4 3 | 4. 3_ b2 3 | b2 1 b7, b2 | 1~:3 0 |`;
    const UD_B = `5 b6 5 4 | 3 4 b2 1 | 5 b6 b7 1' | b6:3 0 | 1' b7 b6 5 | 4 3 4 5 | 3 b2 1 b2 | 1:3 0 |`;
    const OD = `1_ 1,_ 1,_ b2_ 1,_ 1,_ 3_ 1,_`, OG = `4_ 4,_ 4,_ 5_ 4,_ 4,_ b6_ 4,_`, OC = `b7,_ b7,,_ b7,,_ 1_ b7,,_ b7,,_ b2_ b7,,_`, OEb = `b2_ b2,_ b2,_ 3_ b2,_ b2,_ 4_ b2,_`;
    const hD = `1+3+5`, hGm = `4+b6+1'`, hCm = `b7,+b2+4`, hEb = `b2+4+b6`;
    MU.add('battle@arab', {
      title: '沙漠铁骑', key: 'D', bpm: 138, meter: 4, scale: '1 b2 3 4 5 b6 b7', gain: 0.95,
      voices: {
        km: { inst: 'kamancheh', oct: 0, pan: -0.1 },
        mz: { inst: 'zurna', oct: 1, pan: 0.1, gain: 0.8 },
        ud: { inst: 'oud', oct: -1, pan: -0.25 },
        qn: { inst: 'qanun', oct: 0, pan: 0.3 },
        os: { inst: 'stab', oct: -1 },
        ls: { inst: 'lowstr', oct: -2 },
        hns: { inst: 'horns', oct: -1, pan: -0.2, gain: 0.85 },
        ch: { inst: 'choir', oct: -1, gain: 0.6 },
        tp: { inst: 'timpani', oct: -2 },
      },
      kit: {
        d: { inst: 'darbuka', art: 0, pan: 0.1 }, t: { inst: 'darbuka', art: 1, pan: 0.15 }, k: { inst: 'darbuka', art: 2, pan: 0.15 },
        F: { inst: 'daf', art: 0, pan: -0.2 }, f: { inst: 'daf', art: 1, pan: -0.2 }, W: { inst: 'wardrum', art: 0 }, C: { inst: 'bo', pan: -0.3 },
      },
      pats: {
        // Saidi：DUM tek . DUM DUM . tek .
        sI1: { W: 'X.......X.......', F: 'x...............' },
        sI2: { W: 'X.......X...X...', d: 'X.....X.X...X.X.', F: 'x.......x.......' },
        sI3: { W: 'X...X...X.X.XXXX', d: 'X.x.X.x.XxxxXXXX', C: 'X...............' },
        sd: { d: 'X.....X.X.......', t: '..x.........x...', k: '....o.o.....o.o.', W: 'X.......X.......' },
        sdE: { d: 'X.....X.X...X.X.', t: '..x.........x.xx', W: 'X.......X...X...', C: '..............X.' },
        sdB: { d: 'X.....X.X.......', t: '..x...x.....x...', k: '.o..o.o...o..o.o', F: 'x...x...x...x...' },
        sdC1: { d: 'X..X..X.X..X..X.', t: '.x..x..x.x..x..x', W: 'X.......X.......', F: 'x.x.x.x.x.x.x.x.' },
        sdC2: { d: 'X.xxX.xxX.x.rrrr', W: 'X...X...X...X...', C: 'x...............' },
        sdT: { d: 'X.....X.X.......', t: '..x.........x...', k: '....o.o.....o.o.', W: 'X.......X.......', f: 'x.x.x.x.x.x.x.x.' },
      },
      sections: {
        intro: {
          ud: `!mf 1:4* | 1:4* | !< 1:4* | 1:2* 0:2 !f |`,
          os: `0:4 | 0:4 | !mf ${OD} | !< ${OD} !f |`,
          tp: `!mf 1:4 | 0:4 | 1:4 | !< 1* 1* 1* 1* !f |`,
          dr: 'sI1 sI1 sI2 sI3',
        },
        A: {
          km: `!f ${THEME}`,
          os: `!f ${OD} | ${OG} | ${OD} | ${OD} | ${OG} | ${OD} | ${OC} | ${OD} |`,
          ls: `!f 1:4 | 4:4 | 1:4 | 1:4 | 4:4 | 1:4 | b7,:4 | 1:4 |`,
          tp: `!f 1:4 | 4:4 | 0:4 | 1:2 1_ 1_ 1 | 4:4 | 0:4 | b7,:4 | 1_ 1_ 1 1 0 |`,
          dr: 'sd sd sd sdE sd sd sd sdE',
        },
        B: {
          ud: `!f ${UD_B}`,
          qn: `!mf ${UD_B}`,
          os: `!f ${OD} | ${OD} | ${OG} | ${OG} | ${OC} | ${OD} | ${OD} | ${OD} |`,
          ls: `!f 1:4 | 1:4 | 4:4 | 4:4 | b7,:4 | 1:4 | 1:4 | 1:4 |`,
          hns: `!mp ${hD}:4 | ${hD}:4 | ${hGm}:4 | ${hGm}:4 | !< ${hCm}:4 | ${hD}:4 | ${hD}:4 | ${hD}:4 !f |`,
          dr: 'sdB sdB sdB sdE sdB sdB sdB sdE',
        },
        A2: {
          from: 'A',
          mz: `!ff ${THEME}`,
          km: `!f ${THEME}`,
          hns: `!f ${hD}:4 | ${hGm}:4 | ${hD}:4 | ${hD}:4 | ${hGm}:4 | ${hD}:4 | ${hCm}:4 | ${hD}:4 |`,
          ch: `!mf ${hD}:4 | ${hGm}:4 | ${hD}:4 | ${hD}:4 | ${hGm}:4 | ${hD}:4 | ${hCm}:4 | ${hD}:4 |`,
          dr: 'sdT sdT sdT sdE sdT sdT sdT sdE',
        },
        C: {
          hns: `!mf ${hD}:4 | ${hD}:4 | ${hEb}:4 | ${hD}:4 | !< ${hD}:4 | ${hGm}:4 | ${hEb}:4 | ${hD}:4 !f |`,
          ch: `!p ${hD}:4 | ${hD}:4 | ${hEb}:4 | ${hD}:4 | !< ${hD}:4 | ${hGm}:4 | ${hEb}:4 | ${hD}:4 !f |`,
          qn: `!mf 5+1':4* | 5+1':4* | b6+b2':4* | 5+1':4* | 5+1':4* | 4+b6:4* | b6+b2':4* | 5+1':4* |`,
          os: `!f ${OD} | ${OD} | ${OEb} | ${OD} | ${OD} | ${OG} | ${OEb} | ${OD} |`,
          ls: `!f 1:4 | 1:4 | b2:4 | 1:4 | 1:4 | 4:4 | b2:4 | 1:4 |`,
          dr: 'sdC1 sdC1 sdC1 sdC2 sdC1 sdC1 sdC1 sdC2',
        },
        brk: {
          os: `!f ${OD} | ${OD} | ${OD} | !< ${OD} !ff |`,
          tp: `!f 1:4 | 0:4 | 1:4 | !< 1* 1* 1* 1* !ff |`,
          dr: 'sdC1 sdC2 sdC1 sI3',
        },
      },
      form: ['intro', 'A', 'B', 'A2', 'C', 'brk'],
      loopFrom: 'A',
    });
  }

  // ======================================================================
  // 罗马 · 战略地图「罗马和平」 1=C 多利亚调式（主音 D） ♩=84
  // 里拉琴分解和弦，阿夫洛斯管（双管）吹主题；B 段圆号唱出温暖的第二主题，阿夫洛斯在上方对位；
  // 引子有远处的罗马号角；C 段里拉琴独奏（阿夫洛斯休止、只有框鼓轻击），10 小节（4 + 6）
  // 曲式：引子(2) ‖: A(8) B(8) C 里拉琴(10) A'(8) :‖  ≈ 6 + 97 秒
  // ======================================================================
  {
    const AU_A = `2:2 4 5 | 6:2 5_ 4_ 3 | 4 5 6 1' | 6~:3 0 | 2' 1' 6 7 | 1':2 6 5 | 4 3 4. 3_ | 2~:3 0 |`;
    const lDm = `2,_ 6,_ 2_ 4_ 6_ 4_ 2_ 6,_`, lAm = `3,_ 6,_ 1_ 3_ 6_ 3_ 1_ 6,_`, lF = `4,_ 1_ 4_ 6_ 1'_ 6_ 4_ 1_`,
      lG = `5,_ 2_ 5_ 7_ 2'_ 7_ 5_ 2_`, lC = `5,_ 1_ 3_ 5_ 1'_ 5_ 3_ 1_`;
    const Dm = `2+4+6:4`, Am = `1+3+6:4`, F = `1+4+6:4`, G = `2+5+7:4`, C = `1+3+5:4`;
    MU.add('map@roman', {
      title: '罗马和平', key: 'C', bpm: 84, meter: 4, scale: '1 2 3 4 5 6 7', gain: 1.05,
      voices: {
        au: { inst: 'aulos', oct: 0, pan: 0.1 },
        ly: { inst: 'harp', oct: 0, pan: -0.25 },
        lm: { inst: 'harp', oct: 0, pan: 0.15 },
        hn: { inst: 'horn', oct: -1, pan: -0.12 },
        cr: { inst: 'cornu', oct: -1, pan: 0.35, gain: 0.5, rev: 0.6 },
        pad: { inst: 'strings', oct: -1, gain: 0.5 },
        bs: { inst: 'lowstr', oct: -2, gain: 0.7 },
      },
      kit: { F: { inst: 'frame', art: 0, pan: -0.1 }, f: { inst: 'frame', art: 1, pan: 0.1 }, c: { inst: 'crotala', pan: 0.3 } },
      pats: {
        cr1: { c: 'o...............' },
        fS: { F: 'o...............', f: '........o.......' },
        fB: { F: 'o.......o.......', f: '....o.......o...' },
        fBE: { F: 'o.......o.......', f: '....o.......o.oo' },
        fT: { F: 'x.......o.......', f: '....o.....o.o...', c: 'o...............' },
        fTE: { F: 'x.......o...o.o.', f: '....o...........', c: 'o...........o...' },
      },
      sections: {
        intro: {
          ly: `!mp ${lDm} | ${lDm} |`,
          cr: `!mp 2:2 6:2 | 2':3 0 |`,
          pad: `!pp ${Dm} | ${Dm} |`,
          bs: `!pp 2:4 | 2:4 |`,
        },
        A: {
          au: `!mp ${AU_A}`,
          ly: `!p ${lDm} | ${lAm} | ${lF} | ${lAm} | ${lG} | ${lC} | ${lDm} | ${lDm} |`,
          pad: `!pp ${Dm} | ${Am} | ${F} | ${Am} | ${G} | ${C} | ${Dm} | ${Dm} |`,
          bs: `!p 2:4 | 6:4 | 4:4 | 6:4 | 5:4 | 1:4 | 2:4 | 2:4 |`,
          dr: 'cr1 _*3 cr1 _*3',
        },
        B: {
          hn: `!mf 4:2 5 6 | 1':2 7 6 | 5:2 6 5 | 3:3 0 | 4 5 6 1' | 2':2 1' 7 | 6 5 4 3 | 2:3 0 |`,
          au: `!p 6:4 | 3':4 | 1':2 2':2 | 3':4 ; | 6:4 | 7:2 2':2 | 1':2 6:2 | 6:3 0 |`,
          ly: `!p ${lF} | ${lAm} | ${lC} | ${lAm} | ${lF} | ${lG} | ${lDm} | ${lDm} |`,
          pad: `!pp ${F} | ${Am} | ${C} | ${Am} | ${F} | ${G} | ${Dm} | ${Dm} |`,
          bs: `!p 4:4 | 6:4 | 1:4 | 6:4 | 4:4 | 5:4 | 2:4 | 2:4 |`,
          dr: 'fB*7 fBE',
        },
        C: {
          lm: `!mf 6 1' 3'. 2'_ | 1'. 6_ 4:2 | 5 7 2' 1'_ 7_ | 1':2 ; 5 6_ 7_ |
               1':2 6 4 | 5 3 5 1' | 2'. 1'_ 6 4 | 3 6 1' 3' | 2':2 7 5 | !mp 6:2 5 3 |`,
          ly: `!p ${lAm} | ${lDm} | ${lG} | ${lC} | ${lF} | ${lC} | ${lDm} | ${lAm} | ${lG} | ${lAm} |`,
          oct: { ly: -1 },
          bs: `!pp 6:4 | 2:4 | 5:4 | 1:4 | 4:4 | 1:4 | 2:4 | 6:4 | 5:4 | 6:4 |`,
          dr: 'fS*9 fBE',
        },
        A2: {
          from: 'A',
          au: `!mf ${AU_A}`,
          hn: `!mp 2:4 | 3:4 | 4:2 6:2 | 3:4 | 5:4 | 1:4 | 2:2 1:2 | 2:3 0 |`,
          ly: `!mp ${lDm} | ${lAm} | ${lF} | ${lAm} | ${lG} | ${lC} | ${lDm} | ${lDm} |`,
          pad: `!p ${Dm} | ${Am} | ${F} | ${Am} | ${G} | ${C} | ${Dm} | ${Dm} |`,
          dr: 'fT*7 fTE',
        },
      },
      form: ['intro', 'A', 'B', 'C', 'A2'],
      loopFrom: 'A',
    });
  }

  // ======================================================================
  // 罗马 · 战场「军团」 1=F 爱奥利亚调式（主音 D） ♩=120 进行曲
  // 罗马号角（cornu）在战鼓上吹出集结号，圆号奏军团主题（i–VI–III–VII），弦乐顿弓；
  // B 段阿夫洛斯与里拉琴、神秘的行军，C 段合唱有节奏地呐喊，A' 全奏
  // 曲式：引子(4) ‖: A(8) B(8) C(8) A'(8) :‖  ≈ 8 + 64 秒
  // ======================================================================
  {
    const THEME = `6, 3 3. 2_ | 3 4 3:2 | 1 2 3 1 | 7,:3 0 | 6, 3 6. 5_ | 4 3 2 3 | 1 7, 6, 7, | 6,:3 0 |`;
    const O = (lo, hi) => `${lo}_ ${lo}_ ${hi}_ ${lo}_ ${lo}__ ${lo}__ ${lo}_ ${hi}_ ${lo}_`;
    const oD = O('6,,', '6,'), oBb = O('4,', '4'), oF = O('1,', '1'), oC = O('5,', '5'), oGm = O('2,', '2');
    const hDm = `6,+1+3`, hBb = `4,+6,+1`, hF = `1+3+5`, hC = `5,+7,+2`, hGm = `2+4+6`;
    const lDm = `6,_ 3_ 6_ 1'_ 3'_ 1'_ 6_ 3_`, lBb = `4,_ 1_ 4_ 6_ 1'_ 6_ 4_ 1_`, lF = `1_ 5_ 1'_ 3'_ 5'_ 3'_ 1'_ 5_`, lC = `5,_ 2_ 5_ 7_ 2'_ 7_ 5_ 2_`;
    MU.add('battle@roman', {
      title: '军团', key: 'F', bpm: 120, meter: 4, scale: '1 2 3 4 5 6 7', tonic: '6,', gain: 0.95,
      voices: {
        hn: { inst: 'horn', oct: -1, pan: -0.12 },
        cr: { inst: 'cornu', oct: -1, pan: 0.2, gain: 0.85 },
        au: { inst: 'aulos', oct: 0, pan: 0.12 },
        ly: { inst: 'harp', oct: 0, pan: -0.3 },
        hns: { inst: 'horns', oct: -1, pan: -0.25, gain: 0.85 },
        ch: { inst: 'choir', oct: -1, gain: 0.7 },
        pad: { inst: 'strings', oct: -1, gain: 0.6 },
        os: { inst: 'stab', oct: -1 },
        ls: { inst: 'lowstr', oct: -2 },
        tp: { inst: 'timpani', oct: -2 },
      },
      kit: {
        W: { inst: 'wardrum', art: 0 }, w: { inst: 'wardrum', art: 1, pan: 0.2 },
        F: { inst: 'frame', art: 0, pan: -0.15 }, f: { inst: 'frame', art: 1, pan: 0.15 },
        C: { inst: 'bo', pan: -0.3 }, T: { inst: 'tamtam', pan: 0.2 },
      },
      pats: {
        mi1: { W: 'X.......X.......', f: '....x.......x...' },
        mi2: { W: 'X...X...X...X...', f: '..x...x...x...x.', F: 'o.o.o.o.o.o.o.o.' },
        mi3: { W: 'X...X...X.X.XXXX', f: 'x.x.x.x.xxxxxxxx', C: 'X...............' },
        mA: { W: 'X...X...X...X...', w: '..x.......x.x...', F: 'o.o.o.o.o.o.o.o.' },
        mAE: { W: 'X...X...X.X.X.X.', w: '..x.......x.xxxx', F: 'o.o.o.o.o.o.o.o.', C: '..............x.' },
        mB: { W: 'X.......X.......', F: '....o.......o...' },
        mBE: { W: 'X.......X...X.X.', F: '....o.......oooo' },
        mC1: { W: 'X..XX...X..XX...', w: '....x.......x...', F: 'o.o.o.o.o.o.o.o.', C: 'x...............', T: 'x...............' },
        mC: { W: 'X..XX...X..XX...', w: '....x.......x...', F: 'o.o.o.o.o.o.o.o.' },
        mCE: { W: 'X..XX...X.XXXXXX', w: '....x...xxxxxxxx', C: '...............X' },
        mT: { W: 'X...X...X...X...', w: '..x.......x.x...', F: 'o.o.o.o.o.o.o.o.', C: 'x...............' },
      },
      sections: {
        intro: {
          cr: `!f 6,:2 3:2 | 6:4 | 6,:2 3:2 | 6:3 0 |`,
          ls: `!mf ${rep('6,:4', 4)}`,
          tp: `!mf 6,:4 | 0:4 | 6,:4 | !< 6,* 6,* 6,* 6,* !f |`,
          dr: 'mi1 mi1 mi2 mi3',
        },
        A: {
          hn: `!f ${THEME}`,
          cr: `!mf 6,:2 3:2 | 0:4 | 0:4 | 0:4 | 6,:2 3:2 | 0:4 | 0:4 | 0:4 |`,
          os: `!f ${oD} | ${oBb} | ${oF} | ${oC} | ${oD} | ${oBb} | ${oF} | ${oD} |`,
          ls: `!f 6,:4 | 4:4 | 1:4 | 5,:4 | 6,:4 | 4:4 | 1:2 5,:2 | 6,:4 |`,
          hns: `!mp ${hDm}:4 | ${hBb}:4 | ${hF}:4 | ${hC}:4 | ${hDm}:4 | ${hBb}:4 | ${hF}:2 ${hC}:2 | ${hDm}:4 |`,
          tp: `!f 6,:4 | 4:4 | 1:4 | 5,:2 5,_ 5,_ 5, | 6,:4 | 4:4 | 1:2 5,:2 | 6,_ 6,_ 6, 6, 0 |`,
          dr: 'mA mA mA mAE mA mA mA mAE',
        },
        B: {
          au: `!mp 6, 7, 1 2 | 3:2 2 1 | 7, 1 2 3 | 4:3 0 | 3 4 5 4 | 3:2 2 1 | 7,:2 1 7, | 6,:3 0 |`,
          ly: `!mp ${lDm} | ${lF} | ${lC} | ${lBb} | ${lF} | ${lDm} | ${lC} | ${lDm} |`,
          pad: `!p ${hDm}:4* | ${hF}:4* | ${hC}:4* | ${hBb}:4* | ${hF}:4* | ${hDm}:4* | ${hC}:4* | ${hDm}:4* |`,
          ls: `!mp 6,:4 | 1:4 | 5,:4 | 4:4 | 1:4 | 6,:4 | 5,:4 | 6,:4 |`,
          tp: `!mp 6,:4 | 0:4 | 0:4 | 0:4 | 6,:4 | 0:4 | 0:4 | !< 6,* 6,* 6,* 6,* !f |`,
          dr: 'mB*7 mBE',
        },
        C: {
          ch: `!f ${hDm}:2 ${hDm}:2 | ${hBb}:2 ${hBb}:2 | ${hF}:2 ${hF}:2 | ${hC}:4 | ${hDm}:2 ${hDm}:2 | ${hGm}:2 ${hGm}:2 | ${hBb}:2 ${hC}:2 | ${hDm}:4 |`,
          cr: `!f 6,:4 | 0:4 | 6,:2 3:2 | 6:4 | 6,:4 | 0:4 | 6,:2 3:2 | 6:4 |`,
          os: `!f ${oD} | ${oBb} | ${oF} | ${oC} | ${oD} | ${oGm} | ${oBb} | ${oD} |`,
          ls: `!f 6,:4 | 4:4 | 1:4 | 5,:4 | 6,:4 | 2:4 | 4:2 5,:2 | 6,:4 |`,
          tp: `!f 6,:2 6,:2 | 4:2 4:2 | 1:2 1:2 | 5,:4 | 6,:2 6,:2 | 2:2 2:2 | !< 4* 4* 5,* 5,* | 6,:4 !ff |`,
          dr: 'mC1 mC mC mC mC1 mC mC mCE',
        },
        A2: {
          from: 'A',
          hn: `!ff ${THEME}`,
          au: `!f ${THEME}`,
          oct: { au: 1 },
          cr: `!f 6,:2 3:2 | 0:4 | 0:4 | 5,:2 2:2 | 6,:2 3:2 | 0:4 | 0:4 | 6,:4 |`,
          ch: `!f ${hDm}:4 | ${hBb}:4 | ${hF}:4 | ${hC}:4 | ${hDm}:4 | ${hBb}:4 | ${hF}:2 ${hC}:2 | ${hDm}:4 |`,
          hns: `!f ${hDm}:4 | ${hBb}:4 | ${hF}:4 | ${hC}:4 | ${hDm}:4 | ${hBb}:4 | ${hF}:2 ${hC}:2 | ${hDm}:4 |`,
          dr: 'mT mA mA mAE mT mA mA mCE',
        },
      },
      form: ['intro', 'A', 'B', 'C', 'A2'],
      loopFrom: 'A',
    });
  }

  // ======================================================================
  // 凯尔特 / 日耳曼 · 战略地图「迷雾高地」 1=D 多利亚调式（主音 E） 3/4 慢歌 ♩=78
  // 竖琴分解和弦，哨笛吹慢歌（slow air），风笛式持续音轻轻垫底；B 段大提琴唱第二乐句，
  // D 段哨笛的新曲调（12 小节 = 6 + 6，升到高音区再回落），C 段竖琴变奏
  // 曲式：引子(2) ‖: A 哨笛(8) B 大提琴(8) D 哨笛(12) C 竖琴(8) A'(8) :‖  ≈ 5 + 101 秒
  // ======================================================================
  {
    const WH_A = `2:2 3 | 5 3 2 | 1 2 5 | 6:3~ ; | 1' 6 5 | 3:2 5 | 3 2 1 | 2:3~ |`;   // 哨笛最低 D5
    const hEm = `2,_ 6,_ 2_ 4_ 6_ 4_`, hD = `1,_ 5,_ 1_ 3_ 5_ 3_`, hA = `5,_ 2_ 5_ 7_ 2'_ 7_`, hG = `4,_ 1_ 4_ 6_ 1'_ 6_`, hBm = `6,_ 3_ 6_ 1'_ 3'_ 1'_`;
    const Em = `2+4+6:3`, D = `1+3+5:3`, A = `5,+7,+2:3`, G = `4+6+1':3`, Bm = `6,+1+3:3`;
    const HA = `${hEm} | ${hD} | ${hA} | ${hG} | ${hBm} | ${hD} | ${hEm} | ${hEm} |`, PA = `${Em} | ${D} | ${A} | ${G} | ${Bm} | ${D} | ${Em} | ${Em} |`, BA = `2:3 | 1:3 | 5:3 | 4:3 | 6:3 | 1:3 | 2:3 | 2:3 |`;
    MU.add('map@celt', {
      title: '迷雾高地', key: 'D', bpm: 78, meter: 3, scale: '1 2 3 4 5 6 7', gain: 1.05,
      voices: {
        wh: { inst: 'whistle', oct: 1, pan: 0.08 },
        hp: { inst: 'harp', oct: 0, pan: -0.25 },
        hl: { inst: 'harp', oct: -1, pan: 0.25, gain: 0.75 },
        vc: { inst: 'cello', oct: -1, pan: 0.15 },
        dn: { inst: 'drones', oct: -1, gain: 0.55 },
        pad: { inst: 'strings', oct: -1, gain: 0.4 },
        bs: { inst: 'lowstr', oct: -2, gain: 0.55 },
      },
      kit: { B: { inst: 'bodhran', art: 0 }, b: { inst: 'bodhran', art: 1, pan: 0.1 }, r: { inst: 'bodhran', art: 2, pan: 0.2 } },
      pats: {
        bA: { B: 'o...........', b: '....o...o...' },
        bC: { B: 'o.....o.....', r: '...o.....o..' },
        bT: { B: 'x...o...o...', b: '..o...o...o.' },
        bE: { B: 'x...o.o.o.o.', b: '..o.........' },
      },
      sections: {
        intro: {
          hp: `!mp ${hEm} | ${hEm} |`,
          dn: `!pp 2,+6,:3 | 2,+6,:3 |`,
          bs: `!pp 2:3 | 2:3 |`,
        },
        A: {
          wh: `!mp ${WH_A}`,
          hp: `!p ${HA}`,
          dn: `!pp ${rep('2,+6,:3', 8)}`,
          pad: `!pp ${PA}`,
          bs: `!p ${BA}`,
          dr: 'bA _ _ _ bA _ _ _',
        },
        B: {
          vc: `!mf 5:2 6 | 1' 2' 1' | 6 5 6 | 3':3~ | 2' 1' 6 | 5:2 3 | 2 1 2 | 6,:3 |`,
          hp: `!p ${hD} | ${hD} | ${hG} | ${hD} | ${hEm} | ${hA} | ${hEm} | ${hBm} |`,
          pad: `!pp ${D} | ${D} | ${G} | ${D} | ${Em} | ${A} | ${Em} | ${Bm} |`,
          bs: `!p 1:3 | 1:3 | 4:3 | 1:3 | 2:3 | 5:3 | 2:3 | 6:3 |`,
          dr: 'bA*8',
        },
        D: {
          wh: `!p 6:2 1' | 6 5 4 | 3:2 5 | 5:2 2 | !< 2:3~ | 0 1 2 !mp | 4:2 6 | 5 3 1 | 6:2 3 | 2 5 7 | !> 6 5 3 | 2:3~ !p |`,
          hp: `!p ${hEm} | ${hG} | ${hD} | ${hA} | ${hEm} | ${hEm} | ${hG} | ${hD} | ${hBm} | ${hA} | ${hEm} | ${hEm} |`,
          dn: `!pp ${rep('2,+6,:3', 12)}`,
          vc: `!p 2:3 | 4,:3 | 1:3 | 5,:3 | 2:3 | 2:3 | 4,:3 | 1:3 | 6,:3 | 5,:3 | 2:3 | 2:3 |`,
          bs: `!pp 2:3 | 4:3 | 1:3 | 5:3 | 2:3 | 2:3 | 4:3 | 1:3 | 6:3 | 5:3 | 2:3 | 2:3 |`,
          dr: 'bA _ _ _ _ _ bA _ _ _ _ _',
        },
        C: {
          hp: `!mf 2:2 3_ 4_ | 5_ 6_ 3 2 | 1_ 2_ 3 5 | 6:3* | 1'_ 7_ 6 5 | 3_ 4_ 3 5 | 2_ 3_ 1 6, | 2:3* |`,
          hl: `!mp ${HA}`,
          vc: `!p 2:3~ | 1:3 | 5,:3 | 4,:3 | 6,:3 | 1:3 | 2:3 | 2:3 |`,
          dn: `!p ${rep('2,+6,:3', 8)}`,
          bs: `!p ${BA}`,
          dr: 'bC*7 bE',
        },
        A2: {
          from: 'A',
          wh: `!mf ${WH_A}`,
          vc: `!mp 2:3 | 1:3 | 7,:2 1 | 2:3 | 3:3 | 3:2 1 | 2:3 | 2:3 |`,
          hp: `!mp ${HA}`,
          pad: `!p ${PA}`,
          dr: 'bT*7 bE',
        },
      },
      form: ['intro', 'A', 'B', 'D', 'C', 'A2'],
      loopFrom: 'A',
    });
  }

  // ======================================================================
  // 凯尔特 / 日耳曼 · 战场「战笛」 1=D 风笛音阶（A 混合利底亚：低 G 到高 A，主音 A） 12/8（两个 6/8）♪=330
  // 风笛主管（每个音前自动加高音 G 装饰）+ A 持续音，小军鼓与大鼓的鼓队；B 段圆号与合唱和声，
  // C 段只有鼓队、弦乐与圆号（对比），A' 全奏
  // 曲式：引子·鼓队(2) ‖: A(8) B(8) C(8) A'(8) :‖  ≈ 4 + 70 秒
  // ======================================================================
  {
    const P1 = `5. 6_ 7 1':3 2'. 1'_ 7 6:3 | 5. 6_ 5 3':3 2'. 1'_ 7 1':3 | 5. 6_ 7 1':3 2' 3' 2' 1':2 7 | 6 7 6 5:3 5:6 |`;
    const P2 = `2':3 3' 2' 1' 7:2 1' 2':3 | 5':3 3'. 2'_ 1' 2':3 7:3 | 2':2 1' 7 6 5 6. 7_ 1' 2':3 | 1' 7 6 5:3 5:6 |`;
    const os = c => `${c}:2 ${c} ${c}:3 ${c}:2 ${c} ${c}:3`;
    const cA = `5,+2+5`, cD = `1+3+5`, cG = `4+6+1'`, cE = `2+6+2'`;
    const OSP = `${os('5,,')} | ${os('1,')} | ${os('5,,')} | ${os('5,,')} | ${os('5,,')} | ${os('1,')} | ${os('4,,')} | ${os('5,,')} |`;
    const LSP = `5:12 | 1:12 | 5:12 | 5:12 | 5:12 | 1:12 | 4:12 | 5:12 |`;
    const HP = `${cA}:12 | ${cD}:12 | ${cA}:12 | ${cA}:12 | ${cA}:12 | ${cD}:12 | ${cG}:12 | ${cA}:12 |`;
    MU.add('battle@celt', {
      title: '战笛', key: 'D', bpm: 330, meter: 12, scale: '4 5 6 7 1 2 3', tonic: '5,', gain: 0.95,
      accents: [1.12, 0.86, 0.92, 1.04, 0.86, 0.92, 1.08, 0.86, 0.92, 1.04, 0.86, 0.92],
      voices: {
        ch: { inst: 'chanter', oct: 0, pan: 0.05, grace: 17 },
        dn: { inst: 'drones', oct: -1, gain: 0.9 },
        hn: { inst: 'horn', oct: -1, pan: -0.15 },
        hns: { inst: 'horns', oct: -1, pan: -0.25, gain: 0.8 },
        cho: { inst: 'choir', oct: -1, gain: 0.6 },
        hp: { inst: 'harp', oct: 0, pan: 0.3, gain: 0.8 },
        os: { inst: 'stab', oct: -1 },
        ls: { inst: 'lowstr', oct: -2 },
        tp: { inst: 'timpani', oct: -2 },
      },
      kit: {
        S: { inst: 'snare', art: 0, pan: 0.1 }, s: { inst: 'snare', art: 1, pan: 0.1 },
        W: { inst: 'wardrum', art: 0 }, B: { inst: 'bodhran', art: 0, pan: -0.15 }, C: { inst: 'bo', pan: -0.3 },
      },
      pats: {
        ro1: { _step: 0.5, S: 'rrrrrrrrrrrrrrrrrrrrrrrr', W: 'X.......................' },
        ro2: { _step: 0.5, S: 'X.....X.....rrrrrrrrrrrr', W: 'X.....X.....X.....X.....' },
        mar: { _step: 0.5, S: 'X.....x.x...X.....x.x.x.', s: '..o.o.....o...o.o.....o.', W: 'X...........X...........', B: '......o...........o.....' },
        marE: { _step: 0.5, S: 'X.....x.x...rrrrrrX.....', s: '..o.o.....o.............', W: 'X...........X.....X.....', B: '......o.................' },
        marB: { _step: 0.5, S: 'X.....x.x.x.X.....x.x.x.', s: '..o.o.......o.o.........', W: 'X.....X.....X.....X.....', B: '...o.....o.....o.....o..' },
        cor1: { _step: 0.5, S: 'X.x.x.X.x.x.X.x.x.X.x.x.', W: 'X.....X.....X.....X.....', B: '..o.....o.....o.....o...' },
        cor2: { _step: 0.5, S: 'rrrrrrX.....rrrrrrX.x.x.', W: 'X...........X.....X.....', C: 'X.......................' },
        marT: { _step: 0.5, S: 'X.....x.x...X.....x.x.x.', s: '..o.o.....o...o.o.....o.', W: 'X.....X.....X.....X.....', B: '...o.....o.....o.....o..', C: 'x.......................' },
      },
      sections: {
        intro: {
          dn: `0:12 | !mf 5,+5:12 |`,
          tp: `!mf 5:12 | !< 5:3* 5:3* 5:3* 5:3* !f |`,
          dr: 'ro1 ro2',
        },
        A: {
          ch: `!f ${P1} ${P2}`,
          dn: `!mf ${rep('5,+5:12', 8)}`,
          os: `!mf ${OSP}`,
          ls: `!mf ${LSP}`,
          dr: 'mar mar mar marE mar mar mar marE',
        },
        B: {
          ch: `!f ${P1} ${P2}`,
          dn: `!mf ${rep('5,+5:12', 8)}`,
          hns: `!mf ${HP}`,
          cho: `!mp ${HP}`,
          hp: `!mp ${J([cA, cD, cA, cA, cA, cD, cG].map(c => `${c}:6 ${c}:6`).concat([`${cA}:12`]))}`,
          os: `!f ${OSP}`,
          ls: `!f ${LSP}`,
          tp: `!f 5:12 | 1:12 | 5:12 | 5:6 5:3 5:3 | 5:12 | 1:12 | 4:12 | 5:12 |`,
          dr: 'marB marB marB marE marB marB marB marE',
        },
        C: {
          hn: `!mf 5:6 1':3 7:3 | 6:6 5:6 | 5:6 3':3 2':3 | 2':12 | 1':6 7:3 6:3 | 5:6 3:6 | 4:6 6:3 1':3 | 5:12 |`,
          hns: `!mp ${cA}:12 | ${cD}:12 | ${cA}:12 | ${cE}:12 | !< ${cD}:12 | ${cA}:12 | ${cG}:12 | ${cA}:12 !f |`,
          os: `!mf ${OSP}`,
          ls: `!mf ${LSP}`,
          tp: `!mf 5:12 | 1:12 | 5:12 | 2:12 | 1:12 | 5:12 | !< 4:3* 4:3* 4:3* 4:3* | 5:3* 5:3* 5:3* 5:3* !ff |`,
          dr: 'cor1 cor1 cor1 cor2 cor1 cor1 cor1 cor2',
        },
        A2: {
          ch: `!ff ${P1} ${P2}`,
          dn: `!f ${rep('5,+5:12', 8)}`,
          hns: `!f ${HP}`,
          cho: `!f ${HP}`,
          os: `!f ${OSP}`,
          ls: `!f ${LSP}`,
          tp: `!f 5:12 | 1:12 | 5:12 | 5:6 5:3 5:3 | 5:12 | 1:12 | 4:12 | 5:3 5:3 5:6 |`,
          dr: 'marT marB marB marE marT marB marB marE',
        },
      },
      form: ['intro', 'A', 'B', 'C', 'A2'],
      loopFrom: 'A',
    });
  }

  // 各地战场曲：约 160 Hz 以下收 5 dB（大鼓 / 低音弦乐在 60–120 Hz 比 250–500 Hz 的主体高出 8 dB 左右，
  // 手机扬声器放不出，却会推动压缩器与限幅器）
  for (const k of MU.keys()) if (/^battle@/.test(k) && MU.get(k).lowShelf === undefined) MU.get(k).lowShelf = -5;
  // 高频很少的地图曲：6 kHz 以上提 4 dB
  for (const k of ['map@roman', 'map@celt', 'map@seasia']) if (MU.get(k) && MU.get(k).air === undefined) MU.get(k).air = 4;
})();

;
/* ==== js/music-suites.js ==== */
'use strict';
/* ==========================================================================
   君主乐章 · SG.MusicSuites（AUDIO-V4 甲部；第四版要求 7：不同的君主，不同的音乐）
   每位武将（任何人都可能继承势力）一套乐章 = 主题动机（2 小节 4/4 简谱）+ 调色（文化家族、主奏 / 应答乐器、
   速度系数、移调）。buildSuite() 把它变成真正的 SG.Music 曲目：
     · 包装家族现有的 地图 / 议事 / 战斗 / 守城 曲（music-han.js、music-world.js）：
       Mi（4 小节引子）· Mr（每轮循环开头重述）· Mv（D 段：上二度模进、原形、倒影、扩大）· Mt（循环尾的 2 小节）·
       Mc（战斗循环开头的号令）· MB（汉地战斗 B 段前再奏一次号令）· Md（守城：扩大的号令）；
       主奏替换（模板里最忙的连奏声部改用君主的主奏乐器）、移调、改速。
     · 由动机直接生成短曲：victory · defeat · fanfare · clash · clash-b · clash-short · clash-crit；
       ending 的引子由一统者的动机在合唱上奏出。
   动机按目标曲的调式重新拼写（respell），所以同一动机在五声地图曲、Bhairav 战斗曲与 12/8 草原奔马曲里都保持轮廓与节奏。
   42 套手写（HAND，经典 18 君主 + 4 位继承人 + 20 位世界君主），其余由 generate() 按规则生成并冻结在
   js/music-suites-gen.js（tools/build-suites.js 写入；从不手改）；冻结表里没有的武将（模组）在运行时按同一规则、
   排在冻结表之后生成。全部不取 SG.Random（装饰性种子：fnv1a(name + '|' + attempt) + mulberry32）。

   接口（AUDIO-V4 §A11）
     SG.MusicSuites.suiteOf(gen | name)   → { family, motif, lead, answer, tempo, tr, temper, house?, generated? } | null
     SG.MusicSuites.ensure(name)          → 是否已登记 'suite:<name>:<kind>'（12 种，约 0.6 ms；幂等）；同时最多 4 套（玩家、敌方、
                                             最近的外交对象、单挑的一对），更早的注销（SG.Music.remove）
     SG.MusicSuites.resolve(kind, { suite, foe }) → key | null   kind：map council battle battle-defend victory defeat fanfare
                                             clash clash-b clash-short clash-crit ending
     SG.MusicSuites.headCell(name)        → 动机的头三拍（记谱字符串）
     SG.MusicSuites.duel(a, b)            → 'suite-duel:<a>|<b>'（龙争虎斗 + Ma / Mb 两段决斗动机；上一对注销）
     SG.MusicSuites.pin(name)             玩家的乐章不被注销
     纯函数（tests/suites.js、tools/build-suites.js 用）：HAND FAMILY_OF TEMPLATE_CULTURE HUA FAMILY_INST OCT parseMotif respellNote
       seqDeg invDeg scaleInfo render generate signature distance buildSuite temperOf motifShare head familyOf
   依赖：SG.Music 与 music-inst / music-han / music-world 的曲目（ensure / resolve 时才读；载入顺序见 INTEGRATION §11）。
   ========================================================================== */
(function () {
  const SG = (typeof window !== 'undefined' ? window : globalThis).SG = (typeof window !== 'undefined' ? window : globalThis).SG || {};
  const MS = SG.MusicSuites = SG.MusicSuites || {};

  // ------------------------------------------------------------ culture → family / templates --
  // 12 个文化家族（CITY-VIEW §3）：hua han3 wa steppe oasis indic persia arabia nile roman north nanhai
  const FAMILY_OF = {
    han: 'hua', nanman: 'hua', korea: 'han3', wa: 'wa', steppe: 'steppe', sarmatian: 'steppe', tarim: 'oasis',
    kushan: 'indic', india: 'indic', persia: 'persia', arab: 'arabia', moor: 'arabia', africa: 'nile',
    roman: 'roman', celt: 'north', german: 'north', seasia: 'nanhai', yi: 'nanhai',
  };
  // 家族 → 作为编曲模板的现有地域变奏（SG.Music.resolve 的文化）
  const TEMPLATE_CULTURE = {
    hua: 'han', han3: 'korea', wa: 'wa', steppe: 'steppe', oasis: 'kushan', indic: 'kushan', persia: 'persia',
    arabia: 'arab', nile: 'arab', roman: 'roman', north: 'celt', nanhai: 'seasia',
  };
  // 每个乐器角色的汉地乐器；FAMILY_INST（DOMESTIC-FX §8.3，与 music-stings.js 同表）按家族替换
  const HUA = {
    flute: 'dizi', flute2: 'xiao', bow: 'erhu', pluck: 'zheng', pluck2: 'yangqin', pluck3: 'ruan', pluck4: 'qin',
    reed: 'suona', brass: 'horns', brass1: 'horn', bell: 'bianzhong', pad: 'sheng', strings: 'strings', choir: 'choir',
    bass: 'lowstr', timp: 'timpani', drum: 'dagu', drum2: 'tanggu', gong: 'luo', tamtam: 'tamtam', cymbal: 'bo', wood: 'muyu',
  };
  const FAMILY_INST = {
    hua: {},
    han3: { flute: 'daegeum', flute2: 'daegeum', bow: 'haegeum', pluck: 'gayageum', pluck2: 'gayageum', pluck4: 'gayageum', reed: 'piri', drum: 'buk', drum2: 'janggu', gong: 'jing', gong2: 'kkwaeng', cymbal: 'kkwaeng' },
    wa: { flute: 'shinobue', flute2: 'shakuhachi', bow: 'shakuhachi', pluck: 'koto', pluck2: 'koto', pluck3: 'koto', pluck4: 'koto', reed: 'shinobue', drum: 'taiko', drum2: 'taiko' },
    steppe: { flute: 'whistle', flute2: 'overtone', bow: 'morin', pluck: 'dombra', pluck2: 'dombra', pluck3: 'dombra', pluck4: 'dombra', pad: 'kargyraa', drum: 'shamandrum', drum2: 'shamandrum', wood: 'hoof', wood2: 'hoof' },
    oasis: { flute: 'ney', flute2: 'ney', bow: 'kamancheh', pluck2: 'santur', pluck4: 'oud', pad: 'drones', drum: 'daf', drum2: 'darbuka', wood: 'darbuka' },
    indic: { flute: 'bansuri', flute2: 'bansuri', bow: 'bansuri', pluck: 'sitar', pluck2: 'sitar', pluck3: 'sitar', pluck4: 'sitar', pad: 'drones', drum: 'bayan', drum2: 'dayan', wood: 'dayan', bell: 'gender' },
    persia: { flute: 'ney', flute2: 'ney', bow: 'kamancheh', pluck: 'santur', pluck2: 'santur', pluck3: 'oud', pluck4: 'oud', reed: 'zurna', pad: 'drones', drum: 'daf', drum2: 'daf', wood: 'darbuka' },
    arabia: { flute: 'ney', flute2: 'ney', bow: 'kamancheh', pluck: 'oud', pluck2: 'qanun', pluck3: 'oud', pluck4: 'oud', reed: 'zurna', pad: 'drones', drum: 'darbuka', drum2: 'daf', wood: 'darbuka', cymbal: 'crotala' },
    nile: { flute: 'ney', flute2: 'ney', bow: 'ney', pluck: 'harp', pluck2: 'harp', pluck3: 'harp', pluck4: 'harp', reed: 'aulos', pad: 'drones', drum: 'frame', drum2: 'frame', cymbal: 'crotala', gong2: 'crotala' },
    roman: { flute: 'aulos', flute2: 'aulos', bow: 'aulos', pluck: 'harp', pluck2: 'harp', pluck3: 'harp', pluck4: 'harp', reed: 'aulos', brass: 'cornu', brass1: 'cornu', drum: 'wardrum', drum2: 'frame', cymbal: 'crotala', gong2: 'crotala' },
    north: { flute: 'whistle', flute2: 'whistle', bow: 'whistle', pluck: 'harp', pluck2: 'harp', pluck3: 'harp', pluck4: 'harp', reed: 'chanter', brass1: 'cornu', pad: 'drones', drum: 'bodhran', drum2: 'bodhran', wood: 'frame' },
    nanhai: { flute: 'suling', flute2: 'suling', bow: 'suling', pluck: 'saron', pluck2: 'gender', pluck3: 'saron', pluck4: 'gender', bell: 'bonang', drum: 'kendang', drum2: 'kendang', gong: 'kempul', gong2: 'kenong', cymbal: 'kenong', tamtam: 'gongageng' },
  };
  function inst(fam, role) {
    const T = (SG.MusicStings && SG.MusicStings.FAMILY_INST) || FAMILY_INST;
    return (T[fam] || FAMILY_INST[fam] || {})[role] || HUA[role];
  }
  // 有音高的打击乐在鼓谱轨上需要 note（否则引擎没有音高 → NaN；Chromium 渲染时发现，§A7.3）
  const PITCHED_KIT = { kenong: 1, kempul: 1, gongageng: 1, dayan: 1, saron: 1, gender: 1, bonang: 1, bianzhong: 1, timpani: 1 };
  function kitEntry(i, tonic) { return PITCHED_KIT[i] ? { inst: i, note: tonic } : { inst: i }; }
  // 加入的声部用该乐器在全部基础曲目里最常用的八度（冻结：与 music-han / music-world 的曲目一同核对，tests/suites.js）
  const OCT = { horn: -1, erhu: 0, dizi: 1, xiao: 0, zheng: -1, bianzhong: 0, strings: -1, horns: -1, choir: -1, lowstr: -2, timpani: -2, pipa: 0, ruan: -1, pizz: -2, suona: 0, choirOo: -1, stab: -1, qin: -2, sheng: -1, shakuhachi: 0, koto: 0, shinobue: 0, daegeum: 0, haegeum: 0, gayageum: 0, piri: 0, morin: -1, overtone: 1, kargyraa: -2, dombra: -1, saron: 0, bonang: 1, gender: 0, kenong: 0, kempul: -1, gongageng: -2, suling: 0, sitar: 0, bansuri: 0, tanpura: -1, ney: 0, kamancheh: 0, santur: 0, zurna: 1, cornu: -1, oud: -1, qanun: 0, aulos: 0, harp: 0, whistle: 1, cello: -1, drones: -1, chanter: 0 };

  // ------------------------------------------------------------ the 42 hand-composed suites (AUDIO-V4 §A5) --
  // motif：2 小节 4/4 简谱（1 = 模板调的“1”），最后一音为终止音；lead / answer：乐器角色；tempo：模板速度系数；tr：半音
  const HAND = {
    // ---- 中原（经典剧本 18 君主）----
    '董卓':   { family: 'hua', motif: '6,:2 3> #4_ 3_ | 1 7,_ 6,_ 6,:2 |', lead: 'brass', answer: 'bow', tempo: 0.94, tr: -2, temper: 'tyrant', note: '低音铜管拖着增四度，暴君的阴影' },
    '袁绍':   { family: 'hua', motif: '5,. 1_ 3 5 | 6. 5_ 3 1 |', lead: 'brass1', answer: 'bell', tempo: 0.98, tr: 1, temper: 'noble', note: '四世三公：附点的仪仗，钟声应答' },
    '曹操':   { family: 'hua', motif: '6,_ 3_ 6 5. 3_ | 2 3 6,:2 |', lead: 'reed', answer: 'bow', tempo: 1.04, tr: 0, temper: 'hero', note: '羽调式，上冲八度后回落，雄心与诡谲' },
    '刘备':   { family: 'hua', motif: '3 5 6. 1\'_ | 6 5 3:2 |', lead: 'bow', answer: 'flute', tempo: 0.97, tr: 0, temper: 'benevolent', note: '宫调式，二胡的温厚上行，落在角音' },
    '孙坚':   { family: 'hua', motif: '5,_ 5,_ 1 5. 6_ | 1\' 6 5:2 |', lead: 'brass1', answer: 'reed', tempo: 1.05, tr: -1, temper: 'tiger', note: '孙氏家传动机 5, 1 5：四度 + 五度的猛跃' },
    '袁术':   { family: 'hua', motif: '1\'. 6_ 5 3^ | 2 1 2:2 |', lead: 'reed', answer: 'pluck2', tempo: 1.0, tr: 2, temper: 'vain', note: '华丽下行，倚音虚饰，停在商音不解决' },
    '公孙瓒': { family: 'hua', motif: '5_ 5__ 5__ 6_ 5__ 5__ 1\' 6 | 5. 3_ 5:2 |', lead: 'brass1', answer: 'flute', tempo: 1.06, tr: 0, temper: 'cavalry', note: '白马义从：长短短的马蹄节奏' },
    '刘表':   { family: 'hua', motif: '2. 3_ 5 6 | 5 3 2:2 |', lead: 'pluck4', answer: 'flute2', tempo: 0.95, tr: 0, temper: 'scholar', note: '商调式，古琴与箫的平稳级进' },
    '刘焉':   { family: 'hua', motif: '3 5_ 6_ 3\' 2\'_ 1\'_ | 6:2 3:2 |', lead: 'flute2', answer: 'bell', tempo: 0.96, tr: 1, temper: 'mystic', note: '角调式，蜀中的神秘上扬' },
    '马腾':   { family: 'hua', motif: '6, 3_ 3_ 6 3\'_ 2\'_ | 1\' 6 6:2 |', lead: 'bow', answer: 'reed', tempo: 1.04, tr: -2, temper: 'frontier', note: '西凉：羽调式的马步与大跳' },
    '陶谦':   { family: 'hua', motif: '5 3 2. 1_ | 2 3 1:2 |', lead: 'pad', answer: 'flute', tempo: 0.93, tr: 0, temper: 'elder', note: '老成持重，笙的下行' },
    '孔融':   { family: 'hua', motif: '5 6^ 1\' 6_ 5_ | 3 5 5:2 |', lead: 'pluck4', answer: 'flute2', tempo: 0.96, tr: 2, temper: 'scholar', note: '建安文士：琴的倚音与回环' },
    '韩馥':   { family: 'hua', motif: '2 0_ 3_ 2 1 | 6, 1 2:2 |', lead: 'flute2', answer: 'pluck', tempo: 0.97, tr: -1, temper: 'timid', note: '迟疑的休止，商音悬而未决' },
    '张鲁':   { family: 'hua', motif: '3:2 6 5 | 3 2 3:2 |', lead: 'bell', answer: 'flute2', tempo: 0.94, tr: 0, temper: 'priest', note: '五斗米道：编钟的仪式音型' },
    '张杨':   { family: 'hua', motif: '5 5_ 6_ 5 1\' | 6 5 5:2 |', lead: 'reed', answer: 'pluck3', tempo: 1.0, tr: 1, temper: 'plain', note: '朴实的徵调号子' },
    '刘繇':   { family: 'hua', motif: '1 3 2 1_ 6,_ | 5, 6, 1:2 |', lead: 'flute', answer: 'pluck', tempo: 0.98, tr: -1, temper: 'official', note: '扬州：宫调式的低回' },
    '陆康':   { family: 'hua', motif: '6, 1 3. 2_ | 1 6, 6,:2 |', lead: 'bow', answer: 'pluck4', tempo: 0.95, tr: 2, temper: 'loyal', note: '庐江死守：庄重的羽调' },
    '孟获':   { family: 'hua', motif: '6,_ 6,_ 6,_ 1_ 3 3 | 2_ 1_ 6,_ 5,_ 6,:2 |', lead: 'reed', answer: 'bow', tempo: 1.06, tr: -2, temper: 'wild', note: '南中：铜鼓般的重复音' },
    // ---- 可能的继承者（继承家传动机的头三个音）----
    '孙策':   { family: 'hua', motif: '5,_ 5,_ 1 5 1\' | 2\'. 1\'_ 6 5 |', lead: 'reed', answer: 'brass1', tempo: 1.08, tr: -1, temper: 'tiger', house: '孙坚', note: '小霸王：家传头三音，更高更急' },
    '刘璋':   { family: 'hua', motif: '3 5_ 6_ 5 3 | 2 1 6,:2 |', lead: 'flute2', answer: 'pluck', tempo: 0.93, tr: 1, temper: 'timid', house: '刘焉', note: '刘焉的动机向下塌落' },
    '马超':   { family: 'hua', motif: '6, 3_ 3_ 6 6\' | 5\'. 3\'_ 6:2 |', lead: 'reed', answer: 'bow', tempo: 1.08, tr: -2, temper: 'cavalry', house: '马腾', note: '锦马超：家传马步冲上高八度' },
    '公孙康': { family: 'hua', motif: '2 5 2\' 6 | 5 3 2:2 |', lead: 'brass1', answer: 'flute', tempo: 1.0, tr: 0, temper: 'plain', house: '公孙度', note: '承袭辽东的商调' },
    // ---- 世界剧本 ----
    '公孙度': { family: 'hua', motif: '2 5 2\'. 1\'_ | 6 5 2:2 |', lead: 'brass1', answer: 'bow', tempo: 1.0, tr: 0, temper: 'harsh', note: '辽东：北地的商调，四度上冲' },
    '士燮':   { family: 'hua', motif: '3_ 5_ 6 1\' 2\'_ 1\'_ | 6 5:3 |', lead: 'flute', answer: 'pluck', tempo: 0.95, tr: 2, temper: 'scholar', note: '交趾四十年太平：笛子的长句' },
    '卑弥呼': { family: 'wa', motif: '3:2 4 6 | 7^ 6 4 3 |', lead: 'flute', answer: 'pluck', tempo: 0.92, tr: 0, temper: 'shaman', note: '都节音阶，篠笛的鬼道咒语' },
    '卑弥弓呼': { family: 'wa', motif: '6, 7, 3. 4_ | 3 7, 6,:2 |', lead: 'flute2', answer: 'pluck', tempo: 1.03, tr: -1, temper: 'rival', note: '狗奴：低沉的尺八与太鼓' },
    '故国川王': { family: 'han3', motif: '6,:2 2 1 | 3. 2_ 1 6, |', lead: 'flute', answer: 'bow', tempo: 0.98, tr: 0, temper: 'wise', note: '大笒长音，界面调' },
    '首露王': { family: 'han3', motif: '5 3 5 6_ 5_ | 3 2 1:2 |', lead: 'bow', answer: 'pluck', tempo: 0.97, tr: 1, temper: 'founder', note: '卵生的始祖：奚琴与伽倻琴' },
    '魁头':   { family: 'steppe', motif: '1 5 1\':2 | 6 5 3 5 |', lead: 'bow', answer: 'flute2', tempo: 1.02, tr: 0, temper: 'khan', note: '长调的五度、八度大跳' },
    '於夫罗': { family: 'steppe', motif: '6, 6,_ 3_ 6 5 | 3 2_ 1_ 6,:2 |', lead: 'bow', answer: 'pluck', tempo: 1.04, tr: -2, temper: 'exile', note: '南匈奴单于：马头琴的流亡之歌' },
    '胡维色迦': { family: 'indic', motif: '1 5 4 3 | 2 3 1:2 |', lead: 'pluck', answer: 'flute', tempo: 0.98, tr: 0, temper: 'emperor', note: '贵霜：西塔尔的庄严回旋' },
    '耶若室利': { family: 'indic', motif: '1 3 5. 6_ | 5 4 3:2 |', lead: 'flute', answer: 'pluck', tempo: 1.0, tr: 2, temper: 'king', note: '百乘：班苏里的上行' },
    '迦梨迦罗': { family: 'indic', motif: '1\' 7 6 5_ 6_ | 5 3 5:2 |', lead: 'reed', answer: 'pluck', tempo: 1.04, tr: -1, temper: 'hero', note: '朱罗：筑大堤的英雄' },
    '沃洛吉斯': { family: 'persia', motif: '1 3 2. 1_ | 7, 2 1:2 |', lead: 'flute', answer: 'bow', tempo: 0.98, tr: 0, temper: 'kingofkings', note: '安息：奈伊的 Shur 色彩' },
    '戈契赫尔': { family: 'persia', motif: '1 5 6. 5_ | 4 3 2 1 |', lead: 'bow', answer: 'pluck', tempo: 1.0, tr: 1, temper: 'harsh', note: '波西斯：萨珊前夜' },
    '阿布加尔': { family: 'arabia', motif: '1 4. 3_ 2_ 3_ | 2 1 7,:2 |', lead: 'pluck', answer: 'flute', tempo: 0.97, tr: 0, temper: 'pious', note: '埃德萨：乌德的木卡姆' },
    '加达拉特': { family: 'nile', motif: '1 5 4 5 | 3:2 1:2 |', lead: 'reed', answer: 'pluck', tempo: 1.0, tr: 0, temper: 'king', note: '阿克苏姆：竖琴与阿夫洛斯管' },
    '康茂德': { family: 'roman', motif: '1 1_ 5,_ 1 3 | 5. 4_ 3 1 |', lead: 'brass1', answer: 'flute', tempo: 1.02, tr: 0, temper: 'gladiator', note: '罗马的赫拉克勒斯：号角的竞技场' },
    '阿根托科克斯': { family: 'north', motif: '5, 1 1_ 2_ 1 | 5, 6,_ 7,_ 1:2 |', lead: 'reed', answer: 'pluck', tempo: 1.0, tr: 0, temper: 'chieftain', note: '喀里多尼亚：风笛' },
    '巴洛马尔': { family: 'north', motif: '1 1 5. 4_ | 3 2 1:2 |', lead: 'brass1', answer: 'flute', tempo: 1.02, tr: -1, temper: 'warlord', note: '马科曼尼：卢尔号' },
    '菲利默': { family: 'north', motif: '1 3 5 5 | 6 5 3:2 |', lead: 'reed', answer: 'pluck', tempo: 1.0, tr: 1, temper: 'migrant', note: '哥特：迁徙之歌' },
    '区连':   { family: 'nanhai', motif: '3 5 1\' 5 | 3 2 3:2 |', lead: 'flute', answer: 'pluck', tempo: 1.02, tr: 0, temper: 'rebel', note: '林邑：192 年起兵的苏林笛' },
  };

  // ------------------------------------------------------------ motif parsing / respelling (§A4) --
  const DEG_SEMI = [0, 0, 2, 4, 5, 7, 9, 11];
  const SPELL = ['1', 'b2', '2', 'b3', '3', '4', '#4', '5', 'b6', '6', 'b7', '7'];
  function parseMotif(s) {
    const out = [];
    for (const tk of String(s).trim().split(/\s+/)) {
      if (tk === '|') { out.push({ bar: true }); continue; }
      const m = /^([#b]?)([0-7])([',]*)([_.t]*)(?::([0-9.]+))?([~*^v\/\\><)@&]*)$/.exec(tk);
      if (!m) throw new Error('bad motif token ' + tk);
      let dur = m[5] ? parseFloat(m[5]) : 1;
      for (const c of m[4]) dur *= c === '_' ? 0.5 : c === '.' ? 1.5 : 2 / 3;
      let oct = 0; for (const c of m[3]) oct += c === "'" ? 1 : -1;
      out.push({ rest: m[2] === '0', acc: m[1], deg: +m[2], oct, dur, orn: m[6] || '' });
    }
    return out;
  }
  function scaleInfo(scale) {
    const byDeg = {}, pcs = [];
    for (const t of String(scale).trim().split(/\s+/)) {
      const m = /^([#b]?)([1-7])/.exec(t); if (!m) continue;
      const st = DEG_SEMI[+m[2]] + (m[1] === '#' ? 1 : m[1] === 'b' ? -1 : 0);
      const pc = ((st % 12) + 12) % 12;
      if (byDeg[+m[2]] === undefined) byDeg[+m[2]] = pc;
      if (!pcs.includes(pc)) pcs.push(pc);
    }
    return { byDeg, pcs: pcs.sort((a, b) => a - b) };
  }
  // 保留级数，变音记号取自模板调式；调式里没有的级数移到最近的音阶音（动机里明写的变音如董卓的 #4 保留）
  function respellNote(n, sc) {
    if (n.rest || n.bar) return n;
    if (n.acc) return n;
    const pc = sc.byDeg[n.deg];
    if (pc === undefined) {
      const base = DEG_SEMI[n.deg];
      let best = null;
      for (const p of sc.pcs) for (const q of [p - 12, p, p + 12]) if (best === null || Math.abs(q - base) < Math.abs(best - base) || (Math.abs(q - base) === Math.abs(best - base) && q < best)) best = q;
      const abs = 12 * n.oct + best;
      const o = Math.floor(abs / 12), s = SPELL[((abs % 12) + 12) % 12];
      const mm = /^([#b]?)([1-7])$/.exec(s);
      return Object.assign({}, n, { acc: mm[1], deg: +mm[2], oct: o });
    }
    const d = ((pc - DEG_SEMI[n.deg] + 18) % 12) - 6;
    return Object.assign({}, n, { acc: d === 1 ? '#' : d === -1 ? 'b' : '' });
  }
  const noteHead = n => n.rest ? '0' : n.acc + n.deg + (n.oct > 0 ? "'".repeat(n.oct) : ','.repeat(-n.oct));
  function scaleSteps(sc) { const steps = []; for (let o = -3; o <= 3; o++) for (const pc of sc.pcs) steps.push(12 * o + pc); return steps; }
  const absOfNote = n => 12 * n.oct + DEG_SEMI[n.deg] + (n.acc === '#' ? 1 : n.acc === 'b' ? -1 : 0);
  function nearestIdx(steps, a) { let i = 0, best = Infinity; steps.forEach((v, j) => { if (Math.abs(v - a) < best) { best = Math.abs(v - a); i = j; } }); return i; }
  function spellNote(n, t) {
    const o = Math.floor(t / 12), sp = SPELL[((t % 12) + 12) % 12];
    const mm = /^([#b]?)([1-7])$/.exec(sp);
    return Object.assign({}, n, { acc: mm[1], deg: +mm[2], oct: o });
  }
  // D 段（§A7.1）：沿模板音阶把一个已重拼的音移动 k 级（模进）
  function seqDeg(n, k, sc) {
    if (n.rest || n.bar) return n;
    const steps = scaleSteps(sc);
    const i = nearestIdx(steps, absOfNote(n));
    return spellNote(n, steps[Math.max(0, Math.min(steps.length - 1, i + k))]);
  }
  // 以第一个音为轴、按音阶级数倒影（上行一级变成下行一级）
  function invDeg(ns, sc) {
    const steps = scaleSteps(sc);
    const first = ns.find(n => !n.rest && !n.bar);
    if (!first) return ns;
    const i0 = nearestIdx(steps, absOfNote(first));
    return ns.map(n => (n.rest || n.bar) ? n : spellNote(n, steps[Math.max(0, Math.min(steps.length - 1, 2 * i0 - nearestIdx(steps, absOfNote(n))))]));
  }
  function sectionBars(sec) { let m = 0; for (const v of Object.values(sec)) if (typeof v === 'string') m = Math.max(m, (v.match(/\|/g) || []).length); return m; }
  // 循环里出自动机的小节比例（Mi Mr Mt Mv Mc MB Md）；§A12 目标 ≥ 0.25
  function motifShare(P) {
    const i0 = Math.max(0, P.form.indexOf(P.loopFrom));
    let all = 0, mot = 0;
    for (const name of P.form.slice(i0)) { const b = sectionBars(P.sections[name] || {}); all += b; if (/^M[itrvcBd]$/.test(name)) mot += b; }
    return all ? mot / all : 0;
  }
  // 动机（4/4，8 拍）→ 模板拍子的记谱；复拍子把一拍映射为附点一拍，附点对与平均八分变成长短（2 : 1）
  function render(notes, meter, opts) {
    opts = opts || {};
    const scale = opts.aug || 1;
    let f = meter % 3 === 0 && meter >= 6 ? meter / 4 : 1;
    const ev = notes.filter(n => !n.bar).map(n => Object.assign({}, n, { dur: n.dur * scale }));
    let d = ev.map(n => n.dur * f);
    if (f !== 1) {
      for (let i = 0; i + 1 < ev.length; i++) {
        const a = ev[i].dur, b = ev[i + 1].dur;
        if ((a === 1.5 * scale && b === 0.5 * scale) || (a === 0.5 * scale && b === 0.5 * scale)) {
          const tot = (a + b) * f; d[i] = tot * 2 / 3; d[i + 1] = tot / 3; i++;
        } else if (a === 0.75 * scale && b === 0.25 * scale) { const tot = (a + b) * f; d[i] = tot * 2 / 3; d[i + 1] = tot / 3; i++; }
      }
    }
    if (meter === 3) {          // 3/4（凯尔特地图曲）：8 拍 → 3 小节共 9 拍，最后一音延长
      f = 1; d = ev.map(n => n.dur); const sum = d.reduce((x, y) => x + y, 0); d[d.length - 1] += (3 - (Math.round(sum) % 3)) % 3;
    }
    const bar = meter === 3 ? 3 : (f !== 1 ? meter : 4);
    const toks = [];
    let pos = 0;
    ev.forEach((n, i) => {
      let left = d[i];
      let first = true;
      while (left > 1e-9) {
        const room = bar - (pos % bar);
        const take = Math.min(left, room);
        const tail = left - take > 1e-9;
        let t = noteHead(n) + ':' + (+take.toFixed(4));
        if (first && n.orn && !n.rest) t += n.orn.replace(/\)/g, '');
        if (tail && !n.rest) t += ')';
        toks.push(t);
        pos += take; left -= take; first = false;
        if (Math.abs(pos % bar) < 1e-9) toks.push('|');
      }
    });
    if (toks[toks.length - 1] !== '|') toks.push('|');
    return { str: toks.join(' '), beats: pos, bars: Math.round(pos / bar) };
  }
  function rests(bars, meter) { return Array(bars).fill('0:' + meter).join(' | ') + ' |'; }
  function spellAbs(abs) { const o = Math.floor(abs / 12); return SPELL[((abs % 12) + 12) % 12] + (o > 0 ? "'".repeat(o) : ','.repeat(-o)); }
  function droneBars(bars, meter, tonicAbs, fifth) {
    const t = spellAbs(tonicAbs), v = spellAbs(tonicAbs + (fifth === false ? 12 : 7));
    return Array(bars).fill(`${t}+${v}:${meter}`).join(' | ') + ' |';
  }
  function tonicAbsOf(P) {
    const t = P.tonic || String(P.scale || '1').trim().split(/\s+/)[0];
    const m = /^([#b]?)([1-7])([',]*)/.exec(t);
    let o = 0; for (const c of m[3]) o += c === "'" ? 1 : -1;
    return 12 * o + DEG_SEMI[+m[2]] + (m[1] === '#' ? 1 : m[1] === 'b' ? -1 : 0);
  }
  function drumBar(meter, kind) {
    const step = meter >= 6 ? 0.5 : 0.25, n = Math.round(meter / step);
    const a = Array(n).fill('.');
    const beat = meter >= 6 ? 3 : 1;
    for (let b = 0; b < meter; b += beat) {
      const i = Math.round(b / step);
      a[i] = b === 0 ? 'X' : (kind === 'martial' ? 'x' : 'o');
      if (kind === 'martial' && i + Math.round(beat / step / 2) < n) a[i + Math.round(beat / step / 2)] = 'o';
    }
    return { s: a.join(''), step };
  }
  // 头三拍（fanfare / clash / headCell）
  function head(ns) {
    const h = []; let t = 0;
    for (const n of ns) { if (n.bar) continue; if (t >= 3) break; h.push(Object.assign({}, n, { dur: Math.min(n.dur, 3 - t) })); t += Math.min(n.dur, 3 - t); }
    return h;
  }

  // ------------------------------------------------------------ the generator (§A6) --
  function fnv(s) { let h = 2166136261 >>> 0; for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619) >>> 0; } return h >>> 0; }
  function rng(seed) { let a = seed | 0; return () => { a = (a + 0x6D2B79F5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }
  function temperOf(g) {
    const m = Math.max(g.war, g.intel, g.pol);
    if (g.war === m && g.war >= g.intel + 6) return 'martial';
    if (g.intel === m && g.intel >= g.pol) return 'scholar';
    if (g.pol === m) return 'statesman';
    return 'martial';
  }
  const RHY = {
    martial: { a: [[1.5, 0.5, 1, 1], [0.5, 0.5, 1, 1.5, 0.5], [1, 0.5, 0.5, 1, 1], [0.75, 0.25, 1, 2], [1, 1, 0.5, 0.5, 1]],
               b: [[1, 1, 2], [1.5, 0.5, 2], [0.5, 0.5, 1, 2], [1, 3]] },
    scholar: { a: [[2, 1, 1], [1, 1, 1, 0.5, 0.5], [1.5, 0.5, 1, 1], [1, 0.5, 0.5, 2]],
               b: [[1, 1, 2], [2, 2], [1, 3], [0.5, 0.5, 1, 2]] },
    statesman: { a: [[1, 1, 1, 1], [2, 1, 1], [1, 1, 2], [1.5, 0.5, 1, 1]],
                 b: [[1, 1, 2], [2, 2], [1, 1, 1, 1], [1, 3]] },
  };
  function degList(scale) {
    return String(scale).trim().split(/\s+/).map(t => /^([#b]?)([1-7])([',]*)$/.exec(t)).filter(Boolean)
      .map(m => { let o = 0; for (const c of m[3]) o += c === "'" ? 1 : -1; return { acc: m[1], deg: +m[2], oct: o, st: 12 * o + DEG_SEMI[+m[2]] + (m[1] === '#' ? 1 : m[1] === 'b' ? -1 : 0) }; })
      .sort((a, b) => a.st - b.st);
  }
  // g：{ name, war, intel, pol, sex, born }；ctx：{ family, virtue, mapScale }
  function generate(g, ctx, attempt) {
    const R = rng(fnv(g.name + '|' + (attempt || 0)));
    const T = temperOf(g);
    const deg = degList(ctx.mapScale);
    const n = deg.length;
    const at = i => { const o = Math.floor(i / n), d = deg[((i % n) + n) % n]; return { acc: d.acc, deg: d.deg, oct: d.oct + o }; };
    const pick = a => a[Math.floor(R() * a.length)];
    const bar1 = pick(RHY[T].a), bar2 = pick(RHY[T].b);
    const durs = bar1.concat(bar2);
    // 终止音：德 ≥ 60 宫 / 徵，≤ 30 羽 / 商，其余宫 徵 羽（按音级，取家族地图调式里最近的音）
    const near = pc => { let b = 0; deg.forEach((d, i) => { if (Math.abs(((d.st % 12) + 12) % 12 - pc) < Math.abs(((deg[b].st % 12) + 12) % 12 - pc)) b = i; }); return b; };
    const finals = ctx.virtue >= 60 ? [near(0), near(0), near(7)] : ctx.virtue <= 30 ? [near(9), near(2)] : [near(0), near(7), near(9)];
    const fin = pick(finals);
    const leapP = T === 'martial' ? 0.45 : T === 'scholar' ? 0.15 : 0.28;
    let idx = pick(T === 'martial' ? [fin - n, fin, fin + 2] : [fin, fin + 1, fin + 2]);
    const notes = [];
    const stOf = j => { const o = Math.floor(j / n); return deg[((j % n) + n) % n].st + 12 * o; };
    for (let i = 0; i < durs.length; i++) {
      if (i === durs.length - 1) idx = fin + (idx > fin + 3 ? n : 0);
      while (stOf(idx) < -7) idx += n;            // 音域 5, … 3''（−7 … +16 半音）
      while (stOf(idx) > 16) idx -= n;
      notes.push(Object.assign(at(idx), { dur: durs[i], orn: '', rest: false }));
      const leap = R() < leapP;
      const dir = R() < (i < durs.length / 2 ? 0.62 : 0.4) ? 1 : -1;
      idx += dir * (leap ? 2 + Math.floor(R() * 2) : 1);
      idx = Math.max(fin - n, Math.min(fin + n + 2, idx));
    }
    if (T === 'scholar') { let L = 0; notes.forEach((x, i) => { if (x.dur > notes[L].dur) L = i; }); notes[L].orn = '~'; }
    if (T === 'martial') notes[0].orn = '>';
    if (g.sex === 'f' && T !== 'martial') notes[1].orn = notes[1].orn || '^';
    const motif = notes.slice(0, bar1.length).map(x => noteHead(x) + ':' + x.dur + x.orn).join(' ') + ' | ' +
      notes.slice(bar1.length).map(x => noteHead(x) + ':' + x.dur + x.orn).join(' ') + ' |';
    const age = g.born ? 190 - g.born : 35;
    const lead = T === 'martial' ? pick(['reed', 'brass1', 'bow']) : T === 'scholar' ? pick(['flute', 'flute2', 'pluck4']) : pick(['bow', 'pluck', 'flute']);
    const answer = lead === 'pluck' || lead === 'pluck4' ? 'flute' : 'pluck';
    const tempo = +((T === 'martial' ? 1.04 : T === 'scholar' ? 0.96 : 1.0) - (age >= 55 ? 0.03 : 0) + (R() - 0.5) * 0.04).toFixed(3);
    const tr = Math.floor(R() * 5) - 2;
    return { motif, lead, answer, tempo, tr, temper: T, generated: true, attempt: attempt || 0 };
  }

  // ------------------------------------------------------------ distinctness (§A6.7) --
  function signature(motifStr) {
    const ns = parseMotif(motifStr).filter(n => !n.bar && !n.rest);
    const st = ns.map(absOfNote);
    const iv = []; for (let i = 1; i < Math.min(st.length, 7); i++) iv.push(Math.sign(st[i] - st[i - 1]) * Math.min(7, Math.abs(st[i] - st[i - 1])));
    const rh = ns.slice(0, 7).map(n => n.dur);
    return { iv, rh };
  }
  function lev(a, b) {
    const d = Array.from({ length: b.length + 1 }, (_, j) => j);
    for (let i = 1; i <= a.length; i++) { let p = d[0]; d[0] = i; for (let j = 1; j <= b.length; j++) { const t = d[j]; d[j] = Math.min(d[j] + 1, d[j - 1] + 1, p + (a[i - 1] === b[j - 1] ? 0 : 1)); p = t; } }
    return d[b.length];
  }
  function distance(A, B) { return lev(A.iv, B.iv) + 0.5 * lev(A.rh, B.rh); }
  const D_MIN = 3, D_MIN_HOUSE = 2, MAX_ATTEMPT = 64;
  // 调色规则（§A6.7）：同家族的两位起始君主在主奏乐器、速度（≥ 0.03）或调上至少差一项
  function paletteDiffers(a, b, family) {
    return inst(family, a.lead) !== inst(family, b.lead) || Math.abs(a.tempo - b.tempo) >= 0.03 || (a.tr || 0) !== (b.tr || 0);
  }
  // 冻结生成（tools/build-suites.js 与运行时补生成共用）：在 sigs（[name, signature]）与已有乐章之外找一个足够不同的动机
  function generateDistinct(g, ctx, sigs, palette) {
    for (let a = 0; a < MAX_ATTEMPT; a++) {
      const c = generate(g, ctx, a);
      const sg = signature(c.motif);
      const pOk = !palette || palette.every(p => p.family !== ctx.family || paletteDiffers(p, c, ctx.family));
      if (pOk && sigs.every(x => distance(sg, x[1]) >= D_MIN)) return { suite: Object.assign({ family: ctx.family }, c), sig: sg };
    }
    return null;
  }

  // §A10 the house cell: a generated heir of the same family name as the ruler keeps the founder's first three beats;
  // the heir's own notes from beat 3 on follow (tools/build-suites.js applies it to the clan of each starting ruler, then
  // re-checks distinctness: ≥ 2 against the founder, ≥ 3 against everyone else)
  function forceHead(heirMotif, founderMotif) {
    const hd = head(parseMotif(founderMotif));
    const ns = parseMotif(heirMotif).filter(n => !n.bar);
    const rest = [];
    let t = 0;
    for (const n of ns) {
      const a = t, b = t + n.dur; t = b;
      if (b <= 3 + 1e-9) continue;
      rest.push(Object.assign({}, n, { dur: +(b - Math.max(a, 3)).toFixed(4), orn: a < 3 ? '' : n.orn }));
    }
    const all = hd.concat(rest);
    const toks = [];
    let pos = 0, barred = false;
    for (const n of all) {
      toks.push(noteHead(n) + ':' + (+n.dur.toFixed(4)) + (n.orn || '').replace(/\)/g, ''));
      pos += n.dur;
      if (!barred && pos >= 4 - 1e-9) { toks.push('|'); barred = true; }
    }
    if (toks[toks.length - 1] !== '|') toks.push('|');
    return toks.join(' ');
  }

  // ------------------------------------------------------------ piece builder (§A7) --
  function clone(o) { return JSON.parse(JSON.stringify(o)); }
  function buildSuite(MU, id, S, OCTT) {
    OCTT = OCTT || OCT;
    const fam = S.family, cul = TEMPLATE_CULTURE[fam] || 'han';
    const T = k => MU.get(MU.resolve(k, cul)) ? MU.resolve(k, cul) : null;
    const leadI = inst(fam, S.lead), ansI = inst(fam, S.answer);
    const pieces = {};
    const motif = parseMotif(S.motif);
    const voiceOf = (i, extra) => Object.assign({ inst: i, oct: OCTT[i] !== undefined ? OCTT[i] : 0 }, extra || {});
    const padI = fam === 'hua' || fam === 'han3' || fam === 'wa' || fam === 'nanhai' ? 'strings' : (fam === 'steppe' ? 'kargyraa' : 'drones');
    function wrap(kind, tplKey, how) {
      const src = MU.get(tplKey);
      if (!src) return;
      const P = clone(src);
      delete P.key_;
      const meter = P.meter || 4;
      const sc = scaleInfo(P.scale || '1 2 3 5 6');
      const ns = motif.map(n => respellNote(n, sc));
      const tAbs = tonicAbsOf(P);
      P.title = id + '·' + P.title; P.transpose = (P.transpose || 0) + (S.tr || 0);
      P.bpm = Math.round(P.bpm * (S.tempo || 1) * (how.bpmK || 1));
      for (const sec of Object.values(P.sections)) {
        if (sec.bpm) sec.bpm = Math.round(sec.bpm * (S.tempo || 1) * (how.bpmK || 1));
        if (sec.bpmTo) sec.bpmTo = Math.round(sec.bpmTo * (S.tempo || 1) * (how.bpmK || 1));
        if (how.dyn) sec.dyn = +((sec.dyn || 1) * how.dyn).toFixed(3);
        if (how.noDrums) delete sec.dr;
      }
      if (how.noDrums) P.gain = +((P.gain || 1) * 1.26).toFixed(3);   // +2 dB：去掉鼓的议事曲更轻（§A12）
      // 主奏替换（§A7.2）：模板里音符最多的连奏声部改用君主的主奏乐器；拨弦 / 钟 / 垫音主奏不替换
      const LEGATO = MU.INST[how.leadInst || leadI] && MU.INST[how.leadInst || leadI].type === 'legato';
      if (LEGATO && how.swap !== false) {
        let best = null, bestN = 0;
        for (const [vn, v] of Object.entries(P.voices)) {
          if (!MU.INST[v.inst] || MU.INST[v.inst].type !== 'legato') continue;
          let n = 0; for (const sec of Object.values(P.sections)) if (typeof sec[vn] === 'string') n += (sec[vn].match(/(^|\s)[#b]?[1-7]/g) || []).length;
          if (n > bestN) { bestN = n; best = vn; }
        }
        if (best) { P.voices[best] = Object.assign({}, P.voices[best], { inst: how.leadInst || leadI }); P._leadSwap = best + ':' + (how.leadInst || leadI); }
      }
      P.voices.mL = voiceOf(how.leadInst || leadI, { pan: 0.08, gain: 0.95 });
      P.voices.mA = voiceOf(how.ansInst || ansI, { pan: -0.18, gain: 0.8 });
      P.voices.mP = voiceOf(padI, { oct: -1, gain: 0.55 });
      P.voices.mB = voiceOf('lowstr', { oct: -2, gain: 0.6 });
      P.kit = P.kit || {}; P.pats = P.pats || {};
      P.kit.mD = kitEntry(inst(fam, 'drum'), spellAbs(tAbs)); P.kit.mG = kitEntry(inst(fam, 'gong'), spellAbs(tAbs - 12));
      const m1 = render(ns, meter, { aug: how.aug || 1 });
      const bars = m1.bars, mbar = meter === 3 ? 3 : meter;
      const add = [];
      for (const [sec, spec] of Object.entries(how.sections)) {
        const o = {};
        if (spec === 'intro') {             // Mi / Mr：主奏 2 小节，应答 2 小节，持续音
          const ans = render(ns, meter);
          o.mL = m1.str + ' ' + rests(ans.bars, mbar); o.mA = rests(bars, mbar) + ' ' + ans.str;
          o.mP = '!p ' + droneBars(bars + ans.bars, mbar, tAbs); o.mB = '!p ' + droneBars(bars + ans.bars, mbar, tAbs - 12, false);
        } else if (spec === 'develop') {    // Mv（D 段）：应答上二度模进 → 主奏原形 → 应答倒影 → 主奏扩大
          const up = render(ns.map(n => seqDeg(n, 1, sc)), meter), dn = render(invDeg(ns, sc), meter);
          const aug = render(ns, meter, { aug: 2 });
          const total = up.bars + bars + dn.bars + aug.bars;
          o.mA = '!mp ' + up.str + ' ' + rests(bars, mbar) + ' ' + dn.str + ' ' + rests(aug.bars, mbar);
          o.mL = rests(up.bars, mbar) + ' !mf ' + m1.str + ' ' + rests(dn.bars, mbar) + ' !f ' + aug.str;
          o.mP = '!pp ' + droneBars(total, mbar, tAbs); o.mB = '!p ' + droneBars(total, mbar, tAbs - 12, false);
        } else if (spec === 'tag') {        // Mt：应答乐器轻奏动机
          o.mA = '!mp ' + m1.str; o.mP = '!pp ' + droneBars(bars, mbar, tAbs);
        } else if (spec === 'call') {       // Mc / MB / Md：主奏在鼓上奏号令，低音脉动
          o.mL = '!f ' + m1.str; o.mB = '!mf ' + droneBars(bars, mbar, tAbs - 12, false);
          const db = drumBar(mbar, how.martial ? 'martial' : 'plain');
          P.pats['p' + sec] = { _step: db.step, mD: Array(bars).fill(db.s).join(' '), mG: Array(bars).fill(0).map((_, i) => i === 0 ? 'x' + '.'.repeat(db.s.length - 1) : '.'.repeat(db.s.length)).join(' ') };
          o.dr = 'p' + sec;
        }
        P.sections[sec] = o; add.push(sec);
      }
      how.place(P, add);
      pieces[kind] = P;
    }
    const mapK = T('map');
    // D 段 Mv 放在模板 B 段之后；循环里没有 B 段的模板放在循环中部
    const midLoop = (P, sec) => { const i0 = P.form.indexOf(P.loopFrom); const iB = P.form.indexOf('B', i0); if (iB >= i0) { P.form.splice(iB + 1, 0, sec); return; } const n = P.form.length - i0; P.form.splice(i0 + Math.max(1, Math.floor(n / 2)), 0, sec); };
    wrap('map', mapK, { sections: { Mi: 'intro', Mr: 'intro', Mt: 'tag', Mv: 'develop' }, place: (P) => {
      midLoop(P, 'Mv'); const i = P.form.indexOf(P.loopFrom); P.form.splice(i, 0, 'Mr'); P.loopFrom = 'Mr';
      P.form = ['Mi'].concat(P.form, ['Mt']); } });
    const councilK = fam === 'hua' ? 'council' : mapK;
    wrap('council', councilK, { bpmK: fam === 'hua' ? 1 : 0.88, noDrums: fam !== 'hua', dyn: 0.9, leadInst: inst(fam, 'pluck'), sections: { Mi: 'intro', Mt: 'tag' }, place: (P) => { P.form = ['Mi'].concat(P.form, ['Mt']); } });
    wrap('ending', 'ending', { leadInst: 'choir', ansInst: inst(fam, 'brass1') === 'horn' ? 'horn' : inst(fam, 'brass1'), swap: false, sections: { Mi: 'intro' }, place: (P) => { P.form = ['Mi'].concat(P.form); } });
    const batK = T('battle');
    wrap('battle', batK, { martial: true, leadInst: inst(fam, S.lead === 'flute' || S.lead === 'flute2' || S.lead === 'pluck' || S.lead === 'pluck4' ? 'reed' : S.lead), sections: Object.assign({ Mc: 'call', Mv: 'develop' }, fam === 'hua' ? { MB: 'call' } : {}), place: (P) => {
      const i = P.form.indexOf(P.loopFrom); P.form.splice(i, 0, 'Mc'); P.loopFrom = 'Mc';
      if (fam === 'hua' && P.form.indexOf('B') > 0) P.form.splice(P.form.indexOf('B'), 0, 'MB'); else delete P.sections.MB;
      midLoop(P, 'Mv');
    } });
    const defK = fam === 'hua' ? 'battle-defend' : batK;
    wrap('battle-defend', defK, { bpmK: fam === 'hua' ? 1 : 0.85, dyn: 0.88, aug: 2, leadInst: inst(fam, 'bow'), sections: { Md: 'call' }, place: (P) => { const i = P.form.indexOf(P.loopFrom); P.form.splice(i, 0, 'Md'); P.loopFrom = 'Md'; } });
    // 短曲：由动机在战斗模板的调式里生成
    const B = MU.get(batK), M = MU.get(mapK);
    const scB = scaleInfo(B.scale), scM = scaleInfo(M.scale);
    const nsB = motif.map(n => respellNote(n, scB)), nsM = motif.map(n => respellNote(n, scM));
    const tB = tonicAbsOf(B), tM = tonicAbsOf(M);
    const kitF = { D: kitEntry(inst(fam, 'drum'), spellAbs(tB)), t: kitEntry(inst(fam, 'drum2'), spellAbs(tB)), G: kitEntry(inst(fam, 'gong'), spellAbs(tB - 12)), C: kitEntry(inst(fam, 'cymbal'), spellAbs(tB)) };
    const brass = inst(fam, 'brass1') === 'horn' && fam !== 'hua' ? inst(fam, 'reed') : inst(fam, 'brass1');
    // 凯旋（6 小节 ≈ 13.8 秒 ♩104）：铜管在滚奏上奏动机 → 主奏高四度 → 长持的终止音、锣与钹
    {
      const r = render(nsM, 4), up = render(nsM.map(n => n.bar || n.rest ? n : respellNote(Object.assign({}, n, { deg: ((n.deg + 2) % 7) + 1, oct: n.oct + (n.deg + 3 > 7 ? 1 : 0), acc: '' }), scM)), 4);
      pieces.victory = { title: id + '·凯旋', key: M.key, bpm: 104, meter: 4, scale: M.scale, tonic: M.tonic, loop: false, gain: 1.0, transpose: S.tr || 0,
        voices: { L: voiceOf(brass, { pan: 0.1 }), A: voiceOf(leadI, { pan: -0.15 }), H: voiceOf(inst(fam, 'brass'), { oct: -1, gain: 0.8 }), P: voiceOf('strings', { oct: -1, gain: 0.7 }), Bs: voiceOf('lowstr', { oct: -2 }), Tp: voiceOf('timpani', { oct: -2 }) },
        kit: kitF, pats: { roll: { D: 'o.o.o.oooxxxxXXX', G: '................' }, hit: { D: 'X.......x...x...', G: 'X...............' }, end: { D: 'X...............', G: 'X...............', C: 'X...............' } },
        sections: {
          A: { L: '!f ' + r.str, P: '!mf ' + droneBars(2, 4, tM), Bs: '!mf ' + droneBars(2, 4, tM - 12, false), Tp: `!mf ${spellAbs(tM - 12)}:4* | ${spellAbs(tM - 12)}:4 |`, dr: 'roll hit' },
          B: { A: '!f ' + up.str, H: '!f ' + droneBars(2, 4, tM + 5), P: '!f ' + droneBars(2, 4, tM + 5), Bs: '!f ' + droneBars(2, 4, tM - 7, false), dr: 'hit*2' },
          C: { L: '!ff ' + r.str, A: '!f ' + r.str, H: '!f ' + droneBars(2, 4, tM), P: '!f ' + droneBars(2, 4, tM), Bs: '!f ' + droneBars(2, 4, tM - 12, false), dr: 'hit*2' },
          E: { L: `!ff ${spellAbs(tM)}:4 | ${spellAbs(tM)}:4 |`, H: '!ff ' + droneBars(2, 4, tM), P: '!f !> ' + droneBars(2, 4, tM) + ' !p', Bs: '!f ' + droneBars(2, 4, tM - 12, false), Tp: `!f ${spellAbs(tM - 12)}:4* | ${spellAbs(tM - 12)}:4 |`, dr: 'end _' },
        }, form: ['A', 'B', 'E'] };
    }
    // 残阳：动机头四音扩大 ×1.5 在弓弦上，落到战斗终止音，合唱垫音
    {
      const evs = render(nsB.filter(n => !n.bar).slice(0, 4), 4, { aug: 1.5 });
      const totalBars = Math.ceil(evs.beats / 4) + 2;
      const pad = Math.ceil(evs.beats / 4) * 4 - evs.beats;
      pieces.defeat = { title: id + '·残阳', key: B.key, bpm: 60, meter: 4, scale: B.scale, tonic: B.tonic, loop: false, gain: 1.05, transpose: S.tr || 0,
        voices: { L: voiceOf(inst(fam, 'bow'), { pan: 0.05 }), P: voiceOf('choirOo', { oct: -1, gain: 0.6 }), Bs: voiceOf('lowstr', { oct: -2, gain: 0.7 }) },
        sections: { A: {
          L: '!mp ' + evs.str.replace(/\s*\|\s*$/, '') + (pad > 1e-9 ? ` 0:${+pad.toFixed(4)} |` : ' |') + ` !p ${spellAbs(tB)}:4~ | 0:4 |`,
          P: '!pp ' + droneBars(totalBars, 4, tB), Bs: '!pp ' + droneBars(totalBars, 4, tB - 12, false) } }, form: ['A'] };
    }
    // 号令（2 小节 ≈ 3.6 秒 ♩132）：动机头三拍在铜管上，终止音长持，定音鼓与锣——君主的「名帖」
    {
      const h = head(nsM);
      const r = render(h.concat([Object.assign({}, nsM.filter(n => !n.bar && !n.rest).slice(-1)[0], { dur: 5, orn: '' })]), 4);
      pieces.fanfare = { title: id + '·号令', key: M.key, bpm: 132, meter: 4, scale: M.scale, tonic: M.tonic, loop: false, gain: 0.85, transpose: S.tr || 0,
        voices: { L: voiceOf(brass, { pan: 0.05 }), H: voiceOf(inst(fam, 'brass'), { oct: -1, gain: 0.7 }), Tp: voiceOf('timpani', { oct: -2 }) },
        kit: kitF, pats: { f: { D: 'X.......o.o.xxXX X...............', G: '................ X...............' } },
        sections: { A: { L: '!f ' + r.str, H: '!mf 0:3 ' + `${spellAbs(tM)}+${spellAbs(tM + 7)}:1 | ${spellAbs(tM)}+${spellAbs(tM + 7)}:4 |`, Tp: `!mf 0:2 ${spellAbs(tM - 12)}* ${spellAbs(tM - 12)}* | ${spellAbs(tM - 12)}:4 |`, dr: 'f' } }, form: ['A'] };
    }
    // 冲锋乐句（第四版时间轴，§A8）：接触时开始；第 2 小节强拍（♩150 时 1.6 秒）= melee1
    {
      const h = head(nsB);
      const cl = (pat, L2) => ({ title: id + '·冲锋', key: B.key, bpm: 150, meter: 4, scale: B.scale, tonic: B.tonic || spellAbs(tB), loop: false, gain: 0.9,
        voices: { L: voiceOf(brass, { pan: 0.1 }), H: voiceOf(inst(fam, 'brass'), { oct: -1 }), Tp: voiceOf('timpani', { oct: -2 }) }, kit: kitF, pats: { c: pat },
        sections: { A: Object.assign({ dr: 'c' }, L2) }, form: ['A'] });
      const hr = render(h.concat([{ rest: true, dur: 1 }]), 4);
      const fifth = `${spellAbs(tB)}+${spellAbs(tB + 7)}`;
      pieces.clash = cl({ D: 'X...o.x.x.xxXXXX X.....x.X.......', t: '....o.o.xxxxrrrr ..x...x.........', C: '................ X...............', G: '................ X...............' },
        { L: '!f ' + hr.str + ` !ff ${spellAbs(tB + 12)}:2 ${spellAbs(tB)}:2 |`, H: `0:4 | !f ${fifth}:4 |`, Tp: `!mf !< ${spellAbs(tB - 12)}* ${spellAbs(tB - 12)}* ${spellAbs(tB - 12)}* ${spellAbs(tB - 12)}* !f | ${spellAbs(tB - 12)}:2 ${spellAbs(tB - 12)}:2 |` });
      pieces['clash-b'] = cl({ D: 'X.x.X.x.X.x.xxXX X.....x.X.......', t: 'x.x.x.x.xxxxrrrr ..x...x.........', C: '................ X...............', G: '................ X...............' },
        { H: `!mf !< ${fifth}:2 ${spellAbs(tB + 2)}+${spellAbs(tB + 7)}:2 | !ff ${fifth}:4 |`, L: `0:4 | !f ${spellAbs(tB + 12)}:4 |`, Tp: `!mf ${spellAbs(tB - 12)}_ ${spellAbs(tB - 12)}_ ${spellAbs(tB - 12)} ${spellAbs(tB - 12)}_ ${spellAbs(tB - 12)}_ ${spellAbs(tB - 12)} | !f ${spellAbs(tB - 12)}:4 |` });
      const hs = render(h.map(n => Object.assign({}, n, { dur: n.dur / 2 })).concat([{ rest: true, dur: 2.5 }]), 4);
      pieces['clash-short'] = Object.assign(cl({ D: 'x.x.xxxxX.......', t: 'xxxxrrrr........', C: '........X.......', G: '........X.......' },
        { L: '!f ' + hs.str, H: `0:2 !f ${fifth}:2 |`, Tp: `!f ${spellAbs(tB - 12)}_ ${spellAbs(tB - 12)}_ ${spellAbs(tB - 12)} ${spellAbs(tB - 12)}:2 |` }), { title: id + '·冲锋·短' });
      // 会心（攻击画面多出 0.43 秒的慢拍）：一拍头音，第二拍铜管强奏与大锣（= 会心一拍的正中，audio.js 按 tlMap(contact + 0.36) ÷ 速度
      // 往前推一拍开始，所以任何速度下都能对准），其余随慢动作延音
      pieces['clash-crit'] = Object.assign(cl({ D: 'X...X.......x... X.....x.X.......', G: '....X........... X...............', C: '....X........... ................' },
        { L: `!f ${noteHead(h[0])}:1 !ff ${spellAbs(tB + 12)}:3 | ${spellAbs(tB + 12)}:2 ${spellAbs(tB)}:2 |`, H: `0:1 !ff ${fifth}:3 | ${fifth}:4 |`, Tp: `!f ${spellAbs(tB - 12)} ${spellAbs(tB - 12)}* 0:2 | ${spellAbs(tB - 12)}:4 |` }), { title: id + '·会心' });
    }
    return pieces;
  }
  // 单挑（§A9）：龙争虎斗前插 Ma（挑战者的动机）与 Mb（应战者），各在自己家族的主奏上（主奏为拨弦时用吹管），左右分开
  function buildDuel(MU, A, B, names, OCTT) {
    OCTT = OCTT || OCT;
    const src = MU.get('duel');
    if (!src) return null;
    const P = clone(src);
    delete P.key_;
    const sc = scaleInfo(P.scale), tAbs = tonicAbsOf(P);
    const ra = render(parseMotif(A.motif).map(n => respellNote(n, sc)), P.meter || 4), rb = render(parseMotif(B.motif).map(n => respellNote(n, sc)), P.meter || 4);
    const lead = S => inst(S.family, /^pluck/.test(S.lead) ? 'reed' : S.lead);
    const la = lead(A), lb = lead(B);
    P.title = names[0] + '·' + names[1] + '·' + P.title;
    P.voices.MaL = { inst: la, oct: OCTT[la] || 0, pan: -0.3, gain: 0.95 };
    P.voices.MbL = { inst: lb, oct: OCTT[lb] || 0, pan: 0.3, gain: 0.95 };
    P.voices.mB = { inst: 'lowstr', oct: -2, gain: 0.6 };
    const m = P.meter || 4;
    P.sections.Ma = { MaL: '!f ' + ra.str, mB: '!mf ' + droneBars(ra.bars, m, tAbs - 12, false) };
    P.sections.Mb = { MbL: '!f ' + rb.str, mB: '!mf ' + droneBars(rb.bars, m, tAbs - 12, false) };
    const ia = P.form.indexOf('A'); P.form.splice(ia >= 0 ? ia : 0, 0, 'Ma');
    const ib = P.form.indexOf('B'); if (ib >= 0) P.form.splice(ib, 0, 'Mb'); else P.form.push('Mb');
    P.loopFrom = 'Ma';
    return P;
  }

  // ------------------------------------------------------------ roster / runtime generation --
  // 武将资料：游戏中的 SG.G.generals，或剧本数据（SG.Scenarios）
  function genInfo(x) {
    if (!x) return null;
    if (typeof x === 'object') return x;
    const G = SG.G;
    if (G && G.generals) { const g = G.generals.find(o => o.name === x); if (g) return g; }
    const sc = SG.Scenarios;
    if (sc) for (const s of [sc.classic, sc.world]) {
      if (!s || !s.Generals) continue;
      for (const l of s.Generals) {
        const p = l.split('|');
        if (p[0] === x) return { name: p[0], war: +p[1], intel: +p[2], pol: +p[3], factionKey: p[4], culture: p[9] || null };
      }
    }
    return { name: String(x), war: 50, intel: 50, pol: 50 };
  }
  function cultureOfGen(g) {
    if (g.culture) return g.culture;
    try { if (SG.WorldData && SG.WorldData.cultureOfGeneral) { const c = SG.WorldData.cultureOfGeneral(g.name); if (c) return c; } } catch (e) { /* 忽略 */ }
    return 'han';
  }
  function familyOf(gOrCulture) {
    if (typeof gOrCulture === 'string') return FAMILY_OF[gOrCulture] || (SG.cultureBase && FAMILY_OF[SG.cultureBase(gOrCulture)]) || 'hua';
    return familyOf(cultureOfGen(gOrCulture));
  }
  function virtueOf(g) {
    try {
      const G = SG.G;
      if (G && G.factions && g.faction >= 0 && G.factions[g.faction]) return G.factions[g.faction].virtue;
      const key = g.factionKey;
      const sc = SG.Scenarios;
      if (key && sc) for (const s of [sc.classic, sc.world]) for (const l of (s && s.Factions) || []) { const p = l.split('|'); if (p[0] === key) return +p[4]; }
    } catch (e) { /* 忽略 */ }
    return 50;
  }
  function sexOf(g) { if (g.sex) return g.sex; try { return SG.WorldData && SG.WorldData.sexOf ? SG.WorldData.sexOf(g.name) : 'm'; } catch (e) { return 'm'; } }
  function bornOf(g) { if (g.born) return g.born; try { return SG.WorldData && SG.WorldData.bornOf ? SG.WorldData.bornOf(g.name) : null; } catch (e) { return null; } }
  let sigCache = null;
  const runtime = {};       // 冻结表之外、运行时生成的乐章（排在冻结表之后，按首次请求的顺序）
  function allSigs() {
    if (!sigCache) {
      sigCache = [];
      for (const [n, s] of Object.entries(HAND)) sigCache.push([n, signature(s.motif)]);
      for (const [n, s] of Object.entries(MS.GEN || {})) sigCache.push([n, signature(s.motif)]);
    }
    return sigCache;
  }
  function suiteOf(x) {
    if (!x) return null;
    const name = typeof x === 'string' ? x : x.name;
    if (!name) return null;
    if (HAND[name]) return HAND[name];
    const G0 = MS.GEN && MS.GEN[name];
    if (G0) return G0;
    if (runtime[name]) return runtime[name];
    const MU = SG.Music;
    const g = genInfo(x);
    const family = familyOf(g);
    let mapScale = '1 2 3 5 6';
    try { const k = MU && MU.resolve('map', TEMPLATE_CULTURE[family]); if (k && MU.get(k)) mapScale = MU.get(k).scale; } catch (e) { /* 默认五声 */ }
    const ctx = { family, virtue: virtueOf(g), mapScale };
    const gi = { name, war: g.war | 0, intel: g.intel | 0, pol: g.pol | 0, sex: sexOf(g), born: bornOf(g) };
    const r = generateDistinct(gi, ctx, allSigs(), null) || { suite: Object.assign({ family }, generate(gi, ctx, 0)), sig: null };
    if (r.sig) allSigs().push([name, r.sig]);
    runtime[name] = r.suite;
    return r.suite;
  }

  // ------------------------------------------------------------ registration (§A11) --
  const KINDS = ['map', 'council', 'battle', 'battle-defend', 'victory', 'defeat', 'fanfare', 'clash', 'clash-b', 'clash-short', 'clash-crit', 'ending'];
  const MAX_ALIVE = 4;
  const alive = [];          // 已登记乐章的君主名（最近使用的在后）
  const pinned = new Set();
  let duelKey = null;
  function keyOf(name, kind) { return 'suite:' + name + ':' + kind; }
  function inUse(name) {
    try { const k = SG.Sfx && SG.Sfx.playingMusic; return !!(k && k.indexOf('suite:' + name + ':') === 0); } catch (e) { return false; }
  }
  function unregister(name) {
    const MU = SG.Music;
    if (!MU) return;
    for (const k of KINDS) { const key = keyOf(name, k); if (MU.remove) MU.remove(key); else if (MU.PIECES) delete MU.PIECES[key]; }
    const i = alive.indexOf(name); if (i >= 0) alive.splice(i, 1);
  }
  function touch(name) { const i = alive.indexOf(name); if (i >= 0) alive.splice(i, 1); alive.push(name); }
  const stats = { built: 0, buildMs: 0, failed: 0 };
  function ensure(x) {
    const MU = SG.Music;
    if (!MU || !MU.get || !MU.get('map')) return false;
    const name = typeof x === 'string' ? x : x && x.name;
    if (!name) return false;
    if (MU.get(keyOf(name, 'map'))) { touch(name); return true; }
    const S = suiteOf(x);
    if (!S) return false;
    let pieces;
    const t0 = (typeof performance !== 'undefined' && performance.now) ? performance.now() : Date.now();
    try { pieces = buildSuite(MU, name, S); } catch (e) { stats.failed++; if (typeof console !== 'undefined') console.warn('君主乐章生成失败 ' + name, e); return false; }
    for (const [kind, P] of Object.entries(pieces)) MU.add(keyOf(name, kind), P);
    stats.built++; stats.buildMs += ((typeof performance !== 'undefined' && performance.now) ? performance.now() : Date.now()) - t0;
    touch(name);
    // 同时最多 MAX_ALIVE 套：注销最久未用、未钉住、未在播放的
    while (alive.length > MAX_ALIVE) {
      const victim = alive.find(n => n !== name && !pinned.has(n) && !inUse(n));
      if (!victim) break;
      unregister(victim);
    }
    return true;
  }
  // kind → key（opts.suite = 君主名或武将；foe 只用于没有 suite 时）
  function resolve(kind, opts) {
    opts = opts || {};
    const who = opts.suite || opts.foe;
    if (!who || !kind) return null;
    const k = kind === 'clash-c' ? 'clash-b' : kind;
    if (KINDS.indexOf(k) < 0) return null;
    if (!ensure(who)) return null;
    const name = typeof who === 'string' ? who : who.name;
    const key = keyOf(name, k);
    return SG.Music.get(key) ? key : null;
  }
  function headCell(x) {
    const S = suiteOf(x);
    if (!S) return null;
    return head(parseMotif(S.motif)).map(n => noteHead(n) + ':' + (+n.dur.toFixed(4)) + (n.orn || '').replace(/\)/g, '')).join(' ');
  }
  function duel(a, b) {
    const MU = SG.Music;
    if (!MU || !MU.get || !MU.get('duel')) return null;
    const na = typeof a === 'string' ? a : a && a.name, nb = typeof b === 'string' ? b : b && b.name;
    if (!na || !nb) return null;
    const key = 'suite-duel:' + na + '|' + nb;
    if (MU.get(key)) return key;
    const A = suiteOf(a), B = suiteOf(b);
    if (!A || !B) return null;
    let P;
    try { P = buildDuel(MU, A, B, [na, nb]); } catch (e) { if (typeof console !== 'undefined') console.warn(e); return null; }
    if (!P) return null;
    if (duelKey && duelKey !== key && !(SG.Sfx && SG.Sfx.playingMusic === duelKey)) { if (MU.remove) MU.remove(duelKey); else delete MU.PIECES[duelKey]; }
    MU.add(key, P);
    duelKey = key;
    return key;
  }
  function pin(name, on) { if (!name) return; if (on === false) pinned.delete(name); else pinned.add(name); }

  Object.assign(MS, {
    HAND, FAMILY_OF, TEMPLATE_CULTURE, HUA, FAMILY_INST, OCT, KINDS, D_MIN, D_MIN_HOUSE, MAX_ALIVE,
    parseMotif, respellNote, seqDeg, invDeg, scaleInfo, render, generate, generateDistinct, signature, distance, paletteDiffers,
    buildSuite, buildDuel, temperOf, motifShare, head, noteHead, inst, familyOf, fnv, forceHead,
    suiteOf, ensure, resolve, headCell, duel, pin, unregister,
    stats,
    _resetCache() { sigCache = null; for (const k of Object.keys(runtime)) delete runtime[k]; },
  });
  // 访问器（Object.assign 会把 getter 求值成一次性的值，所以单独定义）
  Object.defineProperty(MS, 'alive', { get() { return alive.slice(); }, configurable: true });
  Object.defineProperty(MS, 'runtime', { get() { return Object.assign({}, runtime); }, configurable: true });
  if (!MS.GEN) MS.GEN = {};
})();

;
/* ==== js/music-suites-gen.js ==== */
'use strict';
/* ==========================================================================
   生成的君主乐章（冻结）· SG.MusicSuites.GEN —— 由 tools/build-suites.js 写入，切勿手改（AUDIO-V4 §A6.8）
   1239 名武将（两个剧本名单顺序；手写的 42 套在 js/music-suites.js 的 HAND）。
   字段：family 文化家族 · motif 动机（2 小节 4/4 简谱）· lead / answer 乐器角色 · tempo 速度系数 · tr 移调 · temper 气质 · attempt 重掷次数
   ========================================================================== */
(function () {
  const SG = (typeof window !== 'undefined' ? window : globalThis).SG = (typeof window !== 'undefined' ? window : globalThis).SG || {};
  const MS = SG.MusicSuites = SG.MusicSuites || {};
  MS.GEN = {
  "吕布": {"family":"hua","motif":"5:1.5> 6:0.5 5:1 2:1 | 6,:1 2:1 2:2 |","lead":"brass1","answer":"pluck","tempo":1.025,"tr":-1,"temper":"martial","attempt":0},
  "李儒": {"family":"hua","motif":"6:1.5 1':0.5 2':1 3':1 | 6:0.5 5:0.5 1':1 6:2~ |","lead":"flute","answer":"pluck","tempo":0.958,"tr":0,"temper":"scholar","attempt":0},
  "华雄": {"family":"hua","motif":"6,:0.75> 6,:0.25 6,:1 3:2 | 5:1 2':1 6:2 |","lead":"brass1","answer":"pluck","tempo":1.058,"tr":1,"temper":"martial","attempt":0},
  "李傕": {"family":"hua","motif":"6:1> 2':0.5 6:0.5 1':1 6:1 | 1':0.5 5:0.5 2:1 6:2 |","lead":"reed","answer":"pluck","tempo":1.049,"tr":0,"temper":"martial","attempt":0},
  "郭汜": {"family":"hua","motif":"2':1.5> 5:0.5 1':1 3':1 | 6:1.5 5:0.5 6:2 |","lead":"reed","answer":"pluck","tempo":1.029,"tr":-1,"temper":"martial","attempt":0},
  "张济": {"family":"hua","motif":"5:1> 6:0.5 2':0.5 5:1 2':1 | 6:0.5 5:0.5 1:1 2:2 |","lead":"brass1","answer":"pluck","tempo":1.041,"tr":1,"temper":"martial","attempt":0},
  "樊稠": {"family":"hua","motif":"5:0.5> 6:0.5 1':1 2':1.5 1':0.5 | 6:1 2':3 |","lead":"brass1","answer":"pluck","tempo":1.044,"tr":2,"temper":"martial","attempt":0},
  "徐荣": {"family":"hua","motif":"2':1.5> 6:0.5 1':1 2':1 | 6:1 3':1 6:2 |","lead":"bow","answer":"pluck","tempo":1.044,"tr":2,"temper":"martial","attempt":0},
  "张辽": {"family":"hua","motif":"6:1> 2':1 1':0.5 2':0.5 3':1 | 1':1.5 6:0.5 6:2 |","lead":"bow","answer":"pluck","tempo":1.037,"tr":-1,"temper":"martial","attempt":0},
  "高顺": {"family":"hua","motif":"2:1> 5,:0.5 3:0.5 1':1 6:1 | 1':1 5:1 2:2 |","lead":"bow","answer":"pluck","tempo":1.051,"tr":2,"temper":"martial","attempt":1},
  "贾诩": {"family":"hua","motif":"5:1 1':1 6:1 1':0.5 2':0.5 | 1':2~ 2':2 |","lead":"flute2","answer":"pluck","tempo":0.976,"tr":2,"temper":"scholar","attempt":0},
  "胡轸": {"family":"hua","motif":"6:1> 3':0.5 2':0.5 5:1 1:1 | 6,:0.5 6,:0.5 6,:1 6:2 |","lead":"reed","answer":"pluck","tempo":1.031,"tr":2,"temper":"martial","attempt":0},
  "牛辅": {"family":"hua","motif":"6:1> 5:1 3:0.5 2:0.5 3:1 | 2:1 3:1 6:2 |","lead":"brass1","answer":"pluck","tempo":1.033,"tr":-2,"temper":"martial","attempt":0},
  "颜良": {"family":"hua","motif":"3:1> 5:1 1:0.5 6,:0.5 5,:1 | 1:1 3:1 1:2 |","lead":"bow","answer":"pluck","tempo":1.04,"tr":1,"temper":"martial","attempt":0},
  "文丑": {"family":"hua","motif":"3:0.75> 5:0.25 2:1 5:2 | 1':0.5 3':0.5 1':1 1':2 |","lead":"brass1","answer":"pluck","tempo":1.058,"tr":2,"temper":"martial","attempt":0},
  "田丰": {"family":"hua","motif":"1':2~ 3':1 2':1 | 3':0.5 2':0.5 3':1 5:2 |","lead":"flute","answer":"pluck","tempo":0.943,"tr":2,"temper":"scholar","attempt":1},
  "沮授": {"family":"hua","motif":"1':2~ 6:1 1':1 | 2':1 1':1 5:2 |","lead":"flute2","answer":"pluck","tempo":0.953,"tr":1,"temper":"scholar","attempt":0},
  "审配": {"family":"hua","motif":"2:1 3:1 2:1 3:0.5 5:0.5 | 6:2~ 1':2 |","lead":"flute2","answer":"pluck","tempo":0.964,"tr":0,"temper":"scholar","attempt":0},
  "张郃": {"family":"hua","motif":"2':0.75> 3':0.25 5:1 3:2 | 1:1 6:3 |","lead":"bow","answer":"pluck","tempo":1.04,"tr":-1,"temper":"martial","attempt":0},
  "高览": {"family":"hua","motif":"3:0.5> 2:0.5 5,:1 6,:1.5 1:0.5 | 6,:1.5 5,:0.5 1:2 |","lead":"brass1","answer":"pluck","tempo":1.056,"tr":1,"temper":"martial","attempt":0},
  "逢纪": {"family":"hua","motif":"1':2 2':1 1':1 | 2':1 5:3~ |","lead":"flute","answer":"pluck","tempo":0.971,"tr":-2,"temper":"scholar","attempt":0},
  "郭图": {"family":"hua","motif":"6:1 5:1 3:1 5:0.5 3:0.5 | 5:1 6:1 5:2~ |","lead":"pluck4","answer":"flute","tempo":0.965,"tr":-2,"temper":"scholar","attempt":0},
  "许攸": {"family":"hua","motif":"1':1.5 2':0.5 3':1 2':1 | 1':0.5 6:0.5 1':1 6:2~ |","lead":"flute2","answer":"pluck","tempo":0.968,"tr":-2,"temper":"scholar","attempt":0},
  "麴义": {"family":"hua","motif":"5,:1> 6,:1 1:0.5 6,:0.5 1:1 | 5,:1 5,:1 5:2 |","lead":"reed","answer":"pluck","tempo":1.031,"tr":0,"temper":"martial","attempt":0},
  "夏侯惇": {"family":"hua","motif":"5:1> 2':1 5:0.5 1:0.5 6,:1 | 2:1 1:1 5:2 |","lead":"reed","answer":"pluck","tempo":1.041,"tr":2,"temper":"martial","attempt":0},
  "夏侯渊": {"family":"hua","motif":"5:1> 6:0.5 5:0.5 6:1 5:1 | 1':1 2':1 5:2 |","lead":"reed","answer":"pluck","tempo":1.024,"tr":0,"temper":"martial","attempt":0},
  "曹仁": {"family":"hua","motif":"6,:0.5 3:0.5 6:1 5:1 5:1 | 2':1 6:1 5:2 |","lead":"bow","answer":"pluck","tempo":1.025,"tr":-1,"temper":"martial","attempt":0,"house":"曹操"},
  "曹洪": {"family":"hua","motif":"6,:0.5 3:0.5 6:1 5:1 6:1 | 1':0.5 3':0.5 3':1 1':2 |","lead":"reed","answer":"pluck","tempo":1.025,"tr":2,"temper":"martial","attempt":0,"house":"曹操"},
  "乐进": {"family":"hua","motif":"1:1.5> 2:0.5 5:1 3:1 | 6:1 1:3 |","lead":"brass1","answer":"pluck","tempo":1.058,"tr":-2,"temper":"martial","attempt":0},
  "李典": {"family":"hua","motif":"1:1> 5:1 2':0.5 1':0.5 3':1 | 1':1 1':3 |","lead":"brass1","answer":"pluck","tempo":1.025,"tr":1,"temper":"martial","attempt":0},
  "关羽": {"family":"hua","motif":"5,:0.5> 6,:0.5 1:1 5,:1.5 1:0.5 | 3:1.5 2:0.5 5:2 |","lead":"bow","answer":"pluck","tempo":1.031,"tr":2,"temper":"martial","attempt":0},
  "张飞": {"family":"hua","motif":"5,:1> 2:0.5 1:0.5 5,:1 5,:1 | 5,:1.5 6,:0.5 5:2 |","lead":"reed","answer":"pluck","tempo":1.03,"tr":0,"temper":"martial","attempt":0},
  "简雍": {"family":"hua","motif":"2:1 3:1 1':1 6:1 | 5:1 6:1 3:1 1:1 |","lead":"bow","answer":"pluck","tempo":1.014,"tr":-1,"temper":"statesman","attempt":0},
  "程普": {"family":"hua","motif":"1':1> 5:0.5 6:0.5 5:1 6:1 | 5:0.5 1:0.5 5:1 5:2 |","lead":"brass1","answer":"pluck","tempo":1.058,"tr":1,"temper":"martial","attempt":1},
  "黄盖": {"family":"hua","motif":"3:1.5> 5:0.5 6:1 5:1 | 3:1 1:3 |","lead":"bow","answer":"pluck","tempo":1.036,"tr":0,"temper":"martial","attempt":0},
  "韩当": {"family":"hua","motif":"1':1.5> 5:0.5 6:1 1':1 | 3:0.5 6,:0.5 5,:1 5:2 |","lead":"bow","answer":"pluck","tempo":1.022,"tr":0,"temper":"martial","attempt":0},
  "祖茂": {"family":"hua","motif":"1:1.5> 6,:0.5 2:1 5:1 | 2':1.5 5:0.5 1:2 |","lead":"reed","answer":"pluck","tempo":1.035,"tr":0,"temper":"martial","attempt":0},
  "朱治": {"family":"hua","motif":"2:1 1:1 6,:2 | 1:2 1:2 |","lead":"flute","answer":"pluck","tempo":0.983,"tr":1,"temper":"statesman","attempt":0},
  "纪灵": {"family":"hua","motif":"6,:0.5> 6,:0.5 2:1 6,:1.5 6,:0.5 | 6,:1.5 6,:0.5 6:2 |","lead":"bow","answer":"pluck","tempo":1.035,"tr":0,"temper":"martial","attempt":1},
  "张勋": {"family":"hua","motif":"6:1.5> 2':0.5 6:1 1':1 | 2':1 6:3 |","lead":"brass1","answer":"pluck","tempo":1.056,"tr":1,"temper":"martial","attempt":0},
  "桥蕤": {"family":"hua","motif":"6:1> 2:1 3:0.5 2:0.5 1:1 | 6,:1 6:3 |","lead":"brass1","answer":"pluck","tempo":1.03,"tr":-1,"temper":"martial","attempt":0},
  "雷薄": {"family":"hua","motif":"2:0.75> 5,:0.25 2:1 5:2 | 6:1 5:1 2:2 |","lead":"reed","answer":"pluck","tempo":1.033,"tr":-1,"temper":"martial","attempt":0},
  "阎象": {"family":"hua","motif":"3:1 5:1 3:1 2:0.5 6:0.5 | 1':2~ 2:2 |","lead":"flute","answer":"pluck","tempo":0.944,"tr":-1,"temper":"scholar","attempt":0},
  "杨弘": {"family":"hua","motif":"2:2~ 1:1 3:1 | 5:1 3:1 2:2 |","lead":"flute2","answer":"pluck","tempo":0.977,"tr":0,"temper":"scholar","attempt":0},
  "赵云": {"family":"hua","motif":"5:1> 1:1 2:0.5 3:0.5 1:1 | 6,:1 1:1 5:2 |","lead":"brass1","answer":"pluck","tempo":1.054,"tr":1,"temper":"martial","attempt":0},
  "严纲": {"family":"hua","motif":"6:0.5> 5:0.5 6:1 3':1.5 5:0.5 | 2':1.5 1':0.5 6:2 |","lead":"bow","answer":"pluck","tempo":1.037,"tr":-1,"temper":"martial","attempt":0},
  "田楷": {"family":"hua","motif":"2':1.5> 1':0.5 3':1 1':1 | 6:1 1':1 6:2 |","lead":"bow","answer":"pluck","tempo":1.025,"tr":1,"temper":"martial","attempt":0},
  "公孙越": {"family":"hua","motif":"3:1.5> 1:0.5 2:1 3:1 | 1:1 1:3 |","lead":"brass1","answer":"pluck","tempo":1.059,"tr":2,"temper":"martial","attempt":0},
  "蔡瑁": {"family":"hua","motif":"1:2~ 2:1 3:1 | 2:2 1:2 |","lead":"flute","answer":"pluck","tempo":0.964,"tr":-2,"temper":"scholar","attempt":0},
  "张允": {"family":"hua","motif":"1:1.5> 2:0.5 6:1 2:1 | 3:1 1':3 |","lead":"bow","answer":"pluck","tempo":1.023,"tr":1,"temper":"martial","attempt":0},
  "蒯良": {"family":"hua","motif":"6:1 5:1 6:1 3':0.5 5:0.5 | 6:1 5:1 5:2~ |","lead":"flute","answer":"pluck","tempo":0.971,"tr":-2,"temper":"scholar","attempt":0},
  "蒯越": {"family":"hua","motif":"2:1 3:1 2:1 3:0.5 5:0.5 | 3:1 1:3~ |","lead":"pluck4","answer":"flute","tempo":0.951,"tr":0,"temper":"scholar","attempt":0},
  "文聘": {"family":"hua","motif":"5,:1.5> 5,:0.5 5,:1 6,:1 | 1:1.5 6,:0.5 5:2 |","lead":"reed","answer":"pluck","tempo":1.032,"tr":-2,"temper":"martial","attempt":0},
  "黄祖": {"family":"hua","motif":"3:1> 1':1 3':0.5 6:0.5 2':1 | 6:0.5 1':0.5 6:1 1:2 |","lead":"brass1","answer":"pluck","tempo":1.025,"tr":-1,"temper":"martial","attempt":0},
  "王威": {"family":"hua","motif":"1:1> 5,:0.5 3:0.5 2:1 6,:1 | 5,:1 1:1 1:2 |","lead":"reed","answer":"pluck","tempo":1.046,"tr":0,"temper":"martial","attempt":0},
  "张任": {"family":"hua","motif":"6,:0.75> 6,:0.25 6,:1 6,:2 | 6,:1 6:3 |","lead":"reed","answer":"pluck","tempo":1.045,"tr":-2,"temper":"martial","attempt":0},
  "严颜": {"family":"hua","motif":"1:1> 2:1 3:0.5 6:0.5 1':1 | 3':1.5 3':0.5 1':2 |","lead":"brass1","answer":"pluck","tempo":1.034,"tr":-1,"temper":"martial","attempt":0},
  "黄权": {"family":"hua","motif":"2:1.5 6:0.5 1':1 6:1 | 5:1 1:3~ |","lead":"flute","answer":"pluck","tempo":0.945,"tr":2,"temper":"scholar","attempt":1},
  "张松": {"family":"hua","motif":"5:1.5 6:0.5 1':1 2':1 | 3':0.5 6:0.5 1':1 5:2~ |","lead":"pluck4","answer":"flute","tempo":0.961,"tr":-1,"temper":"scholar","attempt":0},
  "吴懿": {"family":"hua","motif":"1':1> 5:1 2':0.5 5:0.5 2':1 | 1':0.5 6:0.5 1':1 5:2 |","lead":"bow","answer":"pluck","tempo":1.047,"tr":-1,"temper":"martial","attempt":0},
  "冷苞": {"family":"hua","motif":"1':1.5> 6:0.5 5:1 2':1 | 3':1.5 2':0.5 5:2 |","lead":"brass1","answer":"pluck","tempo":1.024,"tr":0,"temper":"martial","attempt":2},
  "韩遂": {"family":"hua","motif":"5:2~ 1:1 2:1 | 3:1 5:1 5:2 |","lead":"pluck4","answer":"flute","tempo":0.97,"tr":1,"temper":"scholar","attempt":1},
  "庞德": {"family":"hua","motif":"3:1.5> 6:0.5 2:1 3:1 | 2:1 1:3 |","lead":"reed","answer":"pluck","tempo":1.035,"tr":1,"temper":"martial","attempt":1},
  "马岱": {"family":"hua","motif":"6,:1 3:0.5 3:0.5 6:1 6:0.5 1':0.5 | 2':1.5 6:0.5 1':2 |","lead":"bow","answer":"pluck","tempo":1.051,"tr":1,"temper":"martial","attempt":0,"house":"马腾"},
  "成宜": {"family":"hua","motif":"1:0.5> 6,:0.5 5,:1 2:1.5 6,:0.5 | 1:1 1:3 |","lead":"bow","answer":"pluck","tempo":1.055,"tr":-1,"temper":"martial","attempt":0},
  "糜竺": {"family":"hua","motif":"3:1 1':1 3':2 | 3':1 3':1 2':1 1':1 |","lead":"pluck","answer":"flute","tempo":1.005,"tr":0,"temper":"statesman","attempt":0},
  "糜芳": {"family":"hua","motif":"3:0.75> 1:0.25 3:1 5:2 | 1':0.5 6:0.5 5:1 1:2 |","lead":"bow","answer":"pluck","tempo":1.043,"tr":2,"temper":"martial","attempt":0},
  "曹豹": {"family":"hua","motif":"1:1> 5:1 2':0.5 3':0.5 2':1 | 3':0.5 3':0.5 3':1 1':2 |","lead":"brass1","answer":"pluck","tempo":1.047,"tr":-2,"temper":"martial","attempt":0},
  "陈登": {"family":"hua","motif":"5:1 3:1 5:1 3:0.5 5:0.5 | 3:2~ 5:2 |","lead":"pluck4","answer":"flute","tempo":0.963,"tr":0,"temper":"scholar","attempt":0},
  "臧霸": {"family":"hua","motif":"3:1.5> 2:0.5 5:1 2':1 | 3':1 1':3 |","lead":"brass1","answer":"pluck","tempo":1.021,"tr":-2,"temper":"martial","attempt":0},
  "武安国": {"family":"hua","motif":"5,:0.5> 6,:0.5 2:1 5:1.5 2':0.5 | 3':0.5 2':0.5 1':1 5:2 |","lead":"reed","answer":"pluck","tempo":1.033,"tr":0,"temper":"martial","attempt":0},
  "王修": {"family":"hua","motif":"6:1.5 3':0.5 5:1 6:1 | 1':2 5:2 |","lead":"bow","answer":"pluck","tempo":1.008,"tr":0,"temper":"statesman","attempt":0},
  "潘凤": {"family":"hua","motif":"3:1> 2:1 5:0.5 2':0.5 3':1 | 1':1 3':1 1':2 |","lead":"bow","answer":"pluck","tempo":1.029,"tr":1,"temper":"martial","attempt":0},
  "耿武": {"family":"hua","motif":"3:1> 2:1 6:0.5 5:0.5 2':1 | 6:0.5 5:0.5 6:1 1':2 |","lead":"bow","answer":"pluck","tempo":1.026,"tr":2,"temper":"martial","attempt":0},
  "沮鹄": {"family":"hua","motif":"1:1 5,:1 6,:1 1:0.5 5:0.5 | 6:0.5 2:0.5 3:1 1:2~ |","lead":"pluck4","answer":"flute","tempo":0.962,"tr":-1,"temper":"scholar","attempt":0},
  "阎圃": {"family":"hua","motif":"5:1 1:0.5 6,:0.5 1:2~ | 6,:1 5,:1 5:2 |","lead":"pluck4","answer":"flute","tempo":0.961,"tr":2,"temper":"scholar","attempt":0},
  "杨任": {"family":"hua","motif":"5,:1> 6,:0.5 5,:0.5 6,:1 1:1 | 5,:1 5:3 |","lead":"brass1","answer":"pluck","tempo":1.032,"tr":-2,"temper":"martial","attempt":0},
  "杨昂": {"family":"hua","motif":"1:1.5> 6,:0.5 3:1 5:1 | 6:1 1:3 |","lead":"bow","answer":"pluck","tempo":1.057,"tr":0,"temper":"martial","attempt":0},
  "张卫": {"family":"hua","motif":"3:2 6:1 6,:1 | 2:1 1:3 |","lead":"brass1","answer":"pluck","tempo":1.025,"tr":2,"temper":"martial","attempt":0,"house":"张鲁"},
  "眭固": {"family":"hua","motif":"1:0.5> 3:0.5 6,:1 1:1.5 2:0.5 | 3:0.5 6,:0.5 1:1 1:2 |","lead":"reed","answer":"pluck","tempo":1.033,"tr":0,"temper":"martial","attempt":0},
  "杨丑": {"family":"hua","motif":"1:1> 2:0.5 1:0.5 3:1 6:1 | 1':0.5 3':0.5 3':1 1':2 |","lead":"reed","answer":"pluck","tempo":1.035,"tr":-2,"temper":"martial","attempt":1},
  "张英": {"family":"hua","motif":"3:0.75> 6:0.25 2:1 5:2 | 3:0.5 5:0.5 2:1 1':2 |","lead":"reed","answer":"pluck","tempo":1.034,"tr":0,"temper":"martial","attempt":1},
  "笮融": {"family":"hua","motif":"6:1> 3':0.5 5:0.5 2':1 3':1 | 5:0.5 2:0.5 6:1 6:2 |","lead":"bow","answer":"pluck","tempo":1.036,"tr":0,"temper":"martial","attempt":0},
  "樊能": {"family":"hua","motif":"2':0.75> 5:0.25 2:1 3:2 | 5:1 2:1 6:2 |","lead":"reed","answer":"pluck","tempo":1.054,"tr":1,"temper":"martial","attempt":0},
  "薛礼": {"family":"hua","motif":"6,:1> 3:0.5 1':0.5 2':1 6:1 | 1':1.5 5:0.5 6:2 |","lead":"brass1","answer":"pluck","tempo":1.044,"tr":-1,"temper":"martial","attempt":0},
  "陆绩": {"family":"hua","motif":"6,:1 1:1 3:1 3:0.5 2:0.5 | 6:0.5 5:0.5 1':1 1':2~ |","lead":"pluck4","answer":"flute","tempo":0.946,"tr":-1,"temper":"scholar","attempt":0,"house":"陆康"},
  "祝融": {"family":"hua","motif":"1':1.5> 6:0.5 5:1 6:1 | 1':1 2':1 5:2 |","lead":"brass1","answer":"pluck","tempo":1.026,"tr":1,"temper":"martial","attempt":0},
  "孟优": {"family":"hua","motif":"1':1.5> 3:0.5 2:1 3:1 | 6,:1.5 5,:0.5 5:2 |","lead":"reed","answer":"pluck","tempo":1.037,"tr":-2,"temper":"martial","attempt":0},
  "兀突骨": {"family":"hua","motif":"6:1> 5:1 3:0.5 1':0.5 5:1 | 3:1.5 5:0.5 6:2 |","lead":"bow","answer":"pluck","tempo":1.04,"tr":-2,"temper":"martial","attempt":0},
  "带来洞主": {"family":"hua","motif":"3:1.5> 2:0.5 1:1 3:1 | 5:1 3:1 1':2 |","lead":"bow","answer":"pluck","tempo":1.04,"tr":1,"temper":"martial","attempt":0},
  "诸葛亮": {"family":"hua","motif":"1':1 2':0.5 3':0.5 2':2 | 5:1 6:3~ |","lead":"flute","answer":"pluck","tempo":0.971,"tr":2,"temper":"scholar","attempt":0},
  "庞统": {"family":"hua","motif":"3:1.5 2:0.5 1:1 2:1 | 1:0.5 2:0.5 3:1 1:2~ |","lead":"flute2","answer":"pluck","tempo":0.949,"tr":-1,"temper":"scholar","attempt":0},
  "徐庶": {"family":"hua","motif":"5:1 6:1 1':1 6:0.5 3':0.5 | 2':1 5:3~ |","lead":"flute","answer":"pluck","tempo":0.943,"tr":2,"temper":"scholar","attempt":0},
  "荀彧": {"family":"hua","motif":"5:1 3:1 5:1 3:1 | 6,:1 5:3 |","lead":"bow","answer":"pluck","tempo":1,"tr":-2,"temper":"statesman","attempt":0},
  "郭嘉": {"family":"hua","motif":"1':1 5:1 6:1 2':0.5 5:0.5 | 3:2~ 6:2 |","lead":"flute2","answer":"pluck","tempo":0.949,"tr":2,"temper":"scholar","attempt":0},
  "荀攸": {"family":"hua","motif":"2:1 1:0.5 2:0.5 3:2~ | 2:1 3:1 1:2 |","lead":"flute2","answer":"pluck","tempo":0.972,"tr":2,"temper":"scholar","attempt":0},
  "程昱": {"family":"hua","motif":"5:1 3:1 2:1 1:0.5 3:0.5 | 2:0.5 3:0.5 2:1 5:2~ |","lead":"flute","answer":"pluck","tempo":0.956,"tr":0,"temper":"scholar","attempt":0},
  "典韦": {"family":"hua","motif":"1':0.5> 6:0.5 1':1 5:1.5 1':0.5 | 5:1 3:1 5:2 |","lead":"reed","answer":"pluck","tempo":1.025,"tr":0,"temper":"martial","attempt":0},
  "许褚": {"family":"hua","motif":"1:0.5> 6,:0.5 2:1 5,:1.5 6,:0.5 | 1:0.5 2:0.5 3:1 1':2 |","lead":"brass1","answer":"pluck","tempo":1.043,"tr":1,"temper":"martial","attempt":0},
  "于禁": {"family":"hua","motif":"1:0.75> 5,:0.25 1:1 5:2 | 3:1.5 5:0.5 1:2 |","lead":"bow","answer":"pluck","tempo":1.051,"tr":1,"temper":"martial","attempt":0},
  "满宠": {"family":"hua","motif":"1':1.5 2':0.5 1':1 6:1 | 1':2~ 5:2 |","lead":"flute","answer":"pluck","tempo":0.97,"tr":-1,"temper":"scholar","attempt":1},
  "徐晃": {"family":"hua","motif":"5:1.5> 6:0.5 5:1 3:1 | 6:1 3:1 5:2 |","lead":"brass1","answer":"pluck","tempo":1.038,"tr":-2,"temper":"martial","attempt":0},
  "司马懿": {"family":"hua","motif":"5:1 6:1 1':1 6:0.5 3:0.5 | 2:0.5 1:0.5 6,:1 5:2~ |","lead":"pluck4","answer":"flute","tempo":0.95,"tr":1,"temper":"scholar","attempt":0},
  "钟繇": {"family":"hua","motif":"1':1.5 6:0.5 5:1 2':1 | 3':1 1':1 5:2 |","lead":"bow","answer":"pluck","tempo":1.006,"tr":0,"temper":"statesman","attempt":1},
  "姜维": {"family":"hua","motif":"2:1 1:0.5 2:0.5 3:2 | 2:1 1:3~ |","lead":"flute","answer":"pluck","tempo":0.975,"tr":-1,"temper":"scholar","attempt":0},
  "周瑜": {"family":"hua","motif":"6:1 1':1 3':1 2':0.5 3':0.5 | 2':1 5:1 6:2~ |","lead":"pluck4","answer":"flute","tempo":0.96,"tr":1,"temper":"scholar","attempt":0},
  "鲁肃": {"family":"hua","motif":"5:1 6:1 1':1 5:0.5 6:0.5 | 1':2~ 5:2 |","lead":"flute2","answer":"pluck","tempo":0.96,"tr":0,"temper":"scholar","attempt":1},
  "张昭": {"family":"hua","motif":"1:1 2:1 1:1 3:1 | 5:2 1:2 |","lead":"bow","answer":"pluck","tempo":0.994,"tr":0,"temper":"statesman","attempt":0},
  "吕蒙": {"family":"hua","motif":"1:1.5 2:0.5 3:1 2:1 | 3:0.5 5:0.5 2':1 1':2~ |","lead":"flute","answer":"pluck","tempo":0.965,"tr":-1,"temper":"scholar","attempt":1},
  "周泰": {"family":"hua","motif":"2':1> 6:0.5 1':0.5 6:1 3':1 | 6:1 6:3 |","lead":"bow","answer":"pluck","tempo":1.041,"tr":0,"temper":"martial","attempt":0},
  "蒋钦": {"family":"hua","motif":"1:0.5> 2:0.5 3:1 5:1.5 3:0.5 | 2:1.5 5,:0.5 1:2 |","lead":"reed","answer":"pluck","tempo":1.058,"tr":-2,"temper":"martial","attempt":0},
  "甘宁": {"family":"hua","motif":"6:0.5> 3:0.5 5:1 6:1.5 3':0.5 | 5:1 6:3 |","lead":"reed","answer":"pluck","tempo":1.047,"tr":2,"temper":"martial","attempt":0},
  "太史慈": {"family":"hua","motif":"5:1> 1':1 2':0.5 5:0.5 3:1 | 6:0.5 1':0.5 5:1 5:2 |","lead":"brass1","answer":"pluck","tempo":1.037,"tr":-1,"temper":"martial","attempt":0},
  "陆逊": {"family":"hua","motif":"2:1.5 3:0.5 5:1 6:1 | 1':2~ 1':2 |","lead":"flute2","answer":"pluck","tempo":0.947,"tr":1,"temper":"scholar","attempt":0},
  "凌统": {"family":"hua","motif":"5:1> 2:1 6,:0.5 5,:0.5 5,:1 | 5,:0.5 2:0.5 1:1 5:2 |","lead":"brass1","answer":"pluck","tempo":1.057,"tr":1,"temper":"martial","attempt":0},
  "黄忠": {"family":"hua","motif":"5,:1.5> 6,:0.5 5,:1 5,:1 | 6,:1 1:1 5:2 |","lead":"bow","answer":"pluck","tempo":1.049,"tr":-2,"temper":"martial","attempt":0},
  "魏延": {"family":"hua","motif":"3:0.75> 2:0.25 5,:1 6,:2 | 5,:0.5 2:0.5 5:1 1':2 |","lead":"brass1","answer":"pluck","tempo":1.025,"tr":-2,"temper":"martial","attempt":0},
  "马良": {"family":"hua","motif":"6:1 1':0.5 6:0.5 1':2~ | 2':1 3':1 5:2 |","lead":"pluck4","answer":"flute","tempo":0.961,"tr":-1,"temper":"scholar","attempt":2},
  "马谡": {"family":"hua","motif":"1':1.5 2':0.5 3':1 5:1 | 3:2~ 5:2 |","lead":"pluck4","answer":"flute","tempo":0.957,"tr":1,"temper":"scholar","attempt":0},
  "法正": {"family":"hua","motif":"1':1.5 5:0.5 6:1 5:1 | 3:1 2:1 6:2~ |","lead":"flute2","answer":"pluck","tempo":0.963,"tr":0,"temper":"scholar","attempt":0},
  "孟达": {"family":"hua","motif":"2':0.5> 1':0.5 3':1 5:1.5 2':0.5 | 1':0.5 6:0.5 3:1 6:2 |","lead":"brass1","answer":"pluck","tempo":1.04,"tr":0,"temper":"martial","attempt":0},
  "王平": {"family":"hua","motif":"2':0.5> 6:0.5 2':1 6:1.5 3:0.5 | 6,:0.5 6,:0.5 6,:1 6:2 |","lead":"brass1","answer":"pluck","tempo":1.054,"tr":-1,"temper":"martial","attempt":1},
  "邓艾": {"family":"hua","motif":"6:1.5 2':0.5 3':1 5:1 | 1':0.5 6:0.5 1':1 5:2~ |","lead":"pluck4","answer":"flute","tempo":0.949,"tr":2,"temper":"scholar","attempt":0},
  "孙乾": {"family":"hua","motif":"3:1 6:1 1':1 3':1 | 3':1 1':1 1':2 |","lead":"flute","answer":"pluck","tempo":1.005,"tr":0,"temper":"statesman","attempt":0},
  "关平": {"family":"hua","motif":"1:1> 2:1 3:0.5 5:0.5 6:1 | 2:1 1:3 |","lead":"bow","answer":"pluck","tempo":1.034,"tr":2,"temper":"martial","attempt":0},
  "周仓": {"family":"hua","motif":"6,:0.5> 6,:0.5 6,:1 6,:1.5 6,:0.5 | 6,:1 6,:1 6:2 |","lead":"brass1","answer":"pluck","tempo":1.053,"tr":0,"temper":"martial","attempt":0},
  "张绣": {"family":"hua","motif":"6,:0.5> 2:0.5 3:1 6,:1.5 6,:0.5 | 6,:1 1:1 6:2 |","lead":"reed","answer":"pluck","tempo":1.021,"tr":-2,"temper":"martial","attempt":0},
  "华佗": {"family":"hua","motif":"1:2~ 2:1 3:1 | 2:1 3:1 1:2 |","lead":"flute","answer":"pluck","tempo":0.968,"tr":2,"temper":"scholar","attempt":0},
  "鲁宗": {"family":"hua","motif":"5:1> 3:1 5:0.5 2':0.5 3':1 | 5:1.5 3:0.5 5:2 |","lead":"bow","answer":"pluck","tempo":1.023,"tr":0,"temper":"martial","attempt":0},
  "蒋琬": {"family":"hua","motif":"5:1.5 2':0.5 5:1 6:1 | 2':1 3':1 1':1 5:1 |","lead":"pluck","answer":"flute","tempo":1.018,"tr":0,"temper":"statesman","attempt":0},
  "刘巴": {"family":"hua","motif":"2':1 3':1 5:2 | 3:1 1':1 6:2 |","lead":"flute","answer":"pluck","tempo":0.983,"tr":1,"temper":"statesman","attempt":0},
  "霍峻": {"family":"hua","motif":"3:1.5> 6,:0.5 2:1 5,:1 | 3:1 1:3 |","lead":"bow","answer":"pluck","tempo":1.022,"tr":2,"temper":"martial","attempt":0},
  "赵范": {"family":"hua","motif":"6:1.5 3':0.5 5:1 6:1 | 5:1 3:1 5:1 5:1 |","lead":"pluck","answer":"flute","tempo":1.002,"tr":0,"temper":"statesman","attempt":0},
  "金旋": {"family":"hua","motif":"6:1> 2':1 1':0.5 2':0.5 5:1 | 3:1.5 1':0.5 6:2 |","lead":"reed","answer":"pluck","tempo":1.054,"tr":-1,"temper":"martial","attempt":0},
  "刘度": {"family":"hua","motif":"1':1 2':1 3':1 6:1 | 1':1 5:3 |","lead":"bow","answer":"pluck","tempo":0.981,"tr":-2,"temper":"statesman","attempt":0},
  "华歆": {"family":"hua","motif":"1:2 2:1 1:1 | 3:2 1:2 |","lead":"flute","answer":"pluck","tempo":1.02,"tr":-1,"temper":"statesman","attempt":0},
  "王朗": {"family":"hua","motif":"6:2 3:1 5:1 | 6:1 5:3 |","lead":"bow","answer":"pluck","tempo":1.01,"tr":1,"temper":"statesman","attempt":0},
  "虞翻": {"family":"hua","motif":"3:1 5:1 1':1 2':0.5 1':0.5 | 3':0.5 3':0.5 2':1 1':2~ |","lead":"flute2","answer":"pluck","tempo":0.965,"tr":-1,"temper":"scholar","attempt":0},
  "严白虎": {"family":"hua","motif":"6,:1.5> 6,:0.5 2:1 3:1 | 2:1 6:3 |","lead":"bow","answer":"pluck","tempo":1.037,"tr":1,"temper":"martial","attempt":0},
  "张燕": {"family":"hua","motif":"3:0.5> 5:0.5 1:1 6,:1.5 3:0.5 | 2:1.5 1:0.5 1:2 |","lead":"reed","answer":"pluck","tempo":1.034,"tr":2,"temper":"martial","attempt":0},
  "沙摩柯": {"family":"hua","motif":"1:0.75> 5,:0.25 6,:1 3:2 | 6:1 1:3 |","lead":"reed","answer":"pluck","tempo":1.051,"tr":1,"temper":"martial","attempt":0},
  "公孙恭": {"family":"hua","motif":"2:1 5:1 2':1 2':1 | 3':1 1':1 5:1 6:1 |","lead":"bow","answer":"pluck","tempo":1.008,"tr":2,"temper":"statesman","attempt":0,"house":"公孙度"},
  "柳毅": {"family":"hua","motif":"2:0.5> 6:0.5 3':1 5:1.5 6:0.5 | 1':0.5 5:0.5 6:1 2:2 |","lead":"brass1","answer":"pluck","tempo":1.027,"tr":2,"temper":"martial","attempt":0},
  "阳仪": {"family":"hua","motif":"6:1 1':1 2':1 3':0.5 5:0.5 | 6:2~ 6:2 |","lead":"pluck4","answer":"flute","tempo":0.959,"tr":-2,"temper":"scholar","attempt":0},
  "公孙模": {"family":"hua","motif":"6:1> 2:0.5 6:0.5 1':1 5:1 | 1':1 6:3 |","lead":"bow","answer":"pluck","tempo":1.023,"tr":0,"temper":"martial","attempt":0},
  "张敞": {"family":"hua","motif":"6:1> 5:1 2':0.5 1':0.5 3':1 | 2':1 6:3 |","lead":"reed","answer":"pluck","tempo":1.04,"tr":2,"temper":"martial","attempt":0},
  "王烈": {"family":"hua","motif":"6:1 1':1 3:2 | 2:1 5:3 |","lead":"bow","answer":"pluck","tempo":0.99,"tr":1,"temper":"statesman","attempt":0},
  "管宁": {"family":"hua","motif":"6:1.5 1':0.5 2':1 3':1 | 2':2~ 6:2 |","lead":"flute2","answer":"pluck","tempo":0.95,"tr":-1,"temper":"scholar","attempt":1},
  "邴原": {"family":"hua","motif":"1':1 2':1 5:2 | 6:2 6:2 |","lead":"flute","answer":"pluck","tempo":0.981,"tr":-1,"temper":"statesman","attempt":0},
  "国渊": {"family":"hua","motif":"3:1 5:1 6:1 1':1 | 6:2 1':2 |","lead":"bow","answer":"pluck","tempo":0.995,"tr":-1,"temper":"statesman","attempt":0},
  "凉茂": {"family":"hua","motif":"6:1 1':1 2':2 | 3':1 5:3 |","lead":"flute","answer":"pluck","tempo":0.986,"tr":-1,"temper":"statesman","attempt":0},
  "延优": {"family":"han3","motif":"1:1 6,:0.5 5,:0.5 3:2 | 5:1 1:3~ |","lead":"flute2","answer":"pluck","tempo":0.969,"tr":1,"temper":"scholar","attempt":0},
  "发歧": {"family":"han3","motif":"3:0.75> 5:0.25 3:1 5:2 | 6:1 1:3 |","lead":"reed","answer":"pluck","tempo":1.025,"tr":-1,"temper":"martial","attempt":0},
  "罽须": {"family":"han3","motif":"1:1> 2:1 3:0.5 2:0.5 1:1 | 5:0.5 2:0.5 6,:1 1:2 |","lead":"brass1","answer":"pluck","tempo":1.024,"tr":2,"temper":"martial","attempt":0},
  "於畀留": {"family":"han3","motif":"6:1.5 5:0.5 6:1 2':1 | 1':1 5:3~ |","lead":"flute","answer":"pluck","tempo":0.971,"tr":2,"temper":"scholar","attempt":0},
  "左可虑": {"family":"han3","motif":"1:1> 6,:1 5,:0.5 3:0.5 5:1 | 1':1 6:1 1':2 |","lead":"bow","answer":"pluck","tempo":1.043,"tr":0,"temper":"martial","attempt":0},
  "优居": {"family":"han3","motif":"1:0.75> 6,:0.25 3:1 5:2 | 6:1 2':1 1':2 |","lead":"brass1","answer":"pluck","tempo":1.049,"tr":2,"temper":"martial","attempt":0},
  "然人": {"family":"han3","motif":"5:1 2':1 1':1 2':0.5 3':0.5 | 2':2~ 5:2 |","lead":"flute","answer":"pluck","tempo":0.947,"tr":-2,"temper":"scholar","attempt":0},
  "乙巴素": {"family":"han3","motif":"1':1 6:1 2:1 3:1 | 5:1 3:1 5:1 5:1 |","lead":"flute","answer":"pluck","tempo":0.985,"tr":0,"temper":"statesman","attempt":0},
  "晏留": {"family":"han3","motif":"2:1 6:1 1':1 2':1 | 3':1 1':3 |","lead":"pluck","answer":"flute","tempo":1.01,"tr":1,"temper":"statesman","attempt":1},
  "高优娄": {"family":"han3","motif":"1:2 5,:1 1:1 | 2:1 3:1 5:1 1:1 |","lead":"flute","answer":"pluck","tempo":1.014,"tr":-2,"temper":"statesman","attempt":0},
  "尉仇台": {"family":"han3","motif":"1:1 5,:1 1:2 | 6,:1 1:3 |","lead":"bow","answer":"pluck","tempo":1.009,"tr":0,"temper":"statesman","attempt":0},
  "简位居": {"family":"han3","motif":"5:1 2:1 5:1 6:1 | 5:1 5:3 |","lead":"pluck","answer":"flute","tempo":1.015,"tr":-1,"temper":"statesman","attempt":1},
  "肖古王": {"family":"han3","motif":"1:1.5> 3:0.5 5:1 2':1 | 3':1 3':1 1':2 |","lead":"reed","answer":"pluck","tempo":1.035,"tr":2,"temper":"martial","attempt":0},
  "仇首": {"family":"han3","motif":"5,:0.75> 6,:0.25 1:1 2:2 | 5,:1 5,:1 5:2 |","lead":"brass1","answer":"pluck","tempo":1.051,"tr":-2,"temper":"martial","attempt":0},
  "真果": {"family":"han3","motif":"5,:0.75> 5,:0.25 5,:1 2:2 | 5,:1 1:1 5:2 |","lead":"reed","answer":"pluck","tempo":1.03,"tr":0,"temper":"martial","attempt":0},
  "古尔": {"family":"han3","motif":"2:1.5 1:0.5 6,:1 1:1 | 6,:2 1:2 |","lead":"bow","answer":"pluck","tempo":1.014,"tr":-1,"temper":"statesman","attempt":0},
  "伐休": {"family":"han3","motif":"3:2~ 2:1 1:1 | 2:2 1:2 |","lead":"flute","answer":"pluck","tempo":0.968,"tr":1,"temper":"scholar","attempt":0},
  "仇道": {"family":"han3","motif":"1:0.75> 6,:0.25 2:1 3:2 | 2:1.5 1:0.5 1:2 |","lead":"brass1","answer":"pluck","tempo":1.046,"tr":-1,"temper":"martial","attempt":0},
  "仇须兮": {"family":"han3","motif":"3:0.75> 2:0.25 5:1 1:2 | 6,:1.5 2:0.5 1':2 |","lead":"bow","answer":"pluck","tempo":1.035,"tr":-1,"temper":"martial","attempt":0},
  "薛支": {"family":"han3","motif":"1:0.75> 5:0.25 2':1 3':2 | 2':1.5 3':0.5 1':2 |","lead":"brass1","answer":"pluck","tempo":1.039,"tr":2,"temper":"martial","attempt":0},
  "奈解": {"family":"han3","motif":"1:1.5 6,:0.5 2:1 3:1 | 1':1 2':1 1':2 |","lead":"bow","answer":"pluck","tempo":0.991,"tr":2,"temper":"statesman","attempt":0},
  "昔于老": {"family":"han3","motif":"1:0.5> 5:0.5 1':1 3:1.5 6:0.5 | 5:1 3:1 1':2 |","lead":"bow","answer":"pluck","tempo":1.047,"tr":1,"temper":"martial","attempt":0},
  "利音": {"family":"han3","motif":"6,:0.5> 1:0.5 5,:1 1:1.5 2:0.5 | 1:1 5:1 6,:2 |","lead":"reed","answer":"pluck","tempo":1.046,"tr":-2,"temper":"martial","attempt":0},
  "助贲": {"family":"han3","motif":"6:2 5:1 3:1 | 2:1 5,:1 5,:1 5:1 |","lead":"bow","answer":"pluck","tempo":0.991,"tr":2,"temper":"statesman","attempt":3},
  "居登": {"family":"han3","motif":"3:1.5 6:0.5 3':1 6:1 | 1':1 1':3 |","lead":"pluck","answer":"flute","tempo":0.999,"tr":1,"temper":"statesman","attempt":0},
  "难升米": {"family":"wa","motif":"4:1 3:0.5 4:0.5 6:2~ | 7:0.5 1':0.5 3':1 1':2 |","lead":"flute","answer":"pluck","tempo":0.941,"tr":1,"temper":"scholar","attempt":0},
  "伊声耆": {"family":"wa","motif":"3':1.5 4:0.5 6:1 7:1 | 1':0.5 3':0.5 1':1 1':2~ |","lead":"flute2","answer":"pluck","tempo":0.941,"tr":-2,"temper":"scholar","attempt":0},
  "都市牛利": {"family":"wa","motif":"4:1.5 3:0.5 4:1 3:1 | 1:0.5 3:0.5 4:1 1':2~ |","lead":"flute2","answer":"pluck","tempo":0.951,"tr":-1,"temper":"scholar","attempt":0},
  "掖邪狗": {"family":"wa","motif":"3':1 1':1 3':1 1':0.5 3':0.5 | 4:0.5 6:0.5 7:1 1':2~ |","lead":"pluck4","answer":"flute","tempo":0.979,"tr":1,"temper":"scholar","attempt":0},
  "载斯乌越": {"family":"wa","motif":"1':1 7:0.5 6:0.5 7:2 | 6:1 1':3~ |","lead":"flute","answer":"pluck","tempo":0.94,"tr":-2,"temper":"scholar","attempt":0},
  "狗古智卑狗": {"family":"wa","motif":"1':1> 7:1 3':0.5 6:0.5 1:1 | 4:1.5 1':0.5 6:2 |","lead":"bow","answer":"pluck","tempo":1.06,"tr":-2,"temper":"martial","attempt":0},
  "骞曼": {"family":"steppe","motif":"6:1.5> 5:0.5 1':1 5:1 | 3:1 6:3 |","lead":"reed","answer":"pluck","tempo":1.041,"tr":0,"temper":"martial","attempt":0},
  "步度根": {"family":"steppe","motif":"6,:0.75> 6,:0.25 1:1 3:2 | 6:1.5 3':0.5 6:2 |","lead":"reed","answer":"pluck","tempo":1.035,"tr":1,"temper":"martial","attempt":0},
  "扶罗韩": {"family":"steppe","motif":"1:1> 2:1 5,:0.5 1:0.5 5:1 | 1':1 6:1 1':2 |","lead":"brass1","answer":"pluck","tempo":1.033,"tr":0,"temper":"martial","attempt":0},
  "轲比能": {"family":"steppe","motif":"5:0.5> 1':0.5 2':1 6:1.5 1':0.5 | 6:1 5:3 |","lead":"bow","answer":"pluck","tempo":1.025,"tr":-2,"temper":"martial","attempt":0},
  "泄归泥": {"family":"steppe","motif":"6,:0.75> 6,:0.25 3:1 6,:2 | 1:1 6,:1 6:2 |","lead":"reed","answer":"pluck","tempo":1.045,"tr":1,"temper":"martial","attempt":0},
  "素利": {"family":"steppe","motif":"3:1> 6,:1 3:0.5 5:0.5 3:1 | 2:0.5 1:0.5 6,:1 1:2 |","lead":"bow","answer":"pluck","tempo":1.057,"tr":0,"temper":"martial","attempt":0},
  "弥加": {"family":"steppe","motif":"3:1> 6:1 3':0.5 2':0.5 3':1 | 2':1 1:3 |","lead":"brass1","answer":"pluck","tempo":1.048,"tr":0,"temper":"martial","attempt":0},
  "阙机": {"family":"steppe","motif":"6,:1> 6,:1 6,:0.5 2:0.5 1:1 | 6,:1 2:1 6:2 |","lead":"reed","answer":"pluck","tempo":1.055,"tr":-2,"temper":"martial","attempt":0},
  "沙末汗": {"family":"steppe","motif":"2':0.5> 1':0.5 2':1 3':1.5 2':0.5 | 6:1 1':1 6:2 |","lead":"reed","answer":"pluck","tempo":1.032,"tr":0,"temper":"martial","attempt":0},
  "成律归": {"family":"steppe","motif":"1:0.5> 6,:0.5 1:1 6,:1.5 3:0.5 | 6,:1 1:3 |","lead":"reed","answer":"pluck","tempo":1.023,"tr":2,"temper":"martial","attempt":0},
  "莫护跋": {"family":"steppe","motif":"5:1> 6:0.5 1':0.5 2':1 3':1 | 2':0.5 1':0.5 2':1 5:2 |","lead":"brass1","answer":"pluck","tempo":1.028,"tr":-2,"temper":"martial","attempt":2},
  "丘力居": {"family":"steppe","motif":"6,:0.5> 2:0.5 5:1 3:1.5 6:0.5 | 1':1.5 3:0.5 6:2 |","lead":"bow","answer":"pluck","tempo":1.04,"tr":1,"temper":"martial","attempt":1},
  "蹋顿": {"family":"steppe","motif":"5,:0.5> 6,:0.5 1:1 3:1.5 6:0.5 | 5:1 5:3 |","lead":"brass1","answer":"pluck","tempo":1.05,"tr":1,"temper":"martial","attempt":0},
  "苏仆延": {"family":"steppe","motif":"3:0.5> 1':0.5 6:1 3:1.5 5:0.5 | 3:1 5:1 1:2 |","lead":"reed","answer":"pluck","tempo":1.026,"tr":0,"temper":"martial","attempt":0},
  "乌延": {"family":"steppe","motif":"2':0.5> 3':0.5 5:1 3:1.5 5:0.5 | 3:1 2:1 6:2 |","lead":"brass1","answer":"pluck","tempo":1.046,"tr":0,"temper":"martial","attempt":0},
  "难楼": {"family":"steppe","motif":"5:1> 1':0.5 3':0.5 2':1 5:1 | 6:1 5:3 |","lead":"bow","answer":"pluck","tempo":1.036,"tr":0,"temper":"martial","attempt":0},
  "楼班": {"family":"steppe","motif":"2':1> 6:1 3':0.5 5:0.5 6:1 | 1':1 3:1 6:2 |","lead":"bow","answer":"pluck","tempo":1.039,"tr":-2,"temper":"martial","attempt":0},
  "寇娄敦": {"family":"steppe","motif":"1:1> 5:0.5 1:0.5 3:1 1':1 | 3':1 1':3 |","lead":"bow","answer":"pluck","tempo":1.026,"tr":0,"temper":"martial","attempt":0},
  "阎柔": {"family":"hua","motif":"1':2 2':1 6:1 | 5:1 5:3 |","lead":"bow","answer":"pluck","tempo":1.001,"tr":-2,"temper":"statesman","attempt":1},
  "普富卢": {"family":"steppe","motif":"3:1> 2:1 6,:0.5 2:0.5 1:1 | 6,:1.5 3:0.5 1:2 |","lead":"brass1","answer":"pluck","tempo":1.03,"tr":0,"temper":"martial","attempt":0},
  "能臣氐": {"family":"steppe","motif":"1':1.5> 2':0.5 6:1 5:1 | 3:1 6,:1 5:2 |","lead":"brass1","answer":"pluck","tempo":1.026,"tr":2,"temper":"martial","attempt":0},
  "呼厨泉": {"family":"steppe","motif":"2':1> 3':0.5 6:0.5 1':1 2':1 | 5:1 3:1 6:2 |","lead":"brass1","answer":"pluck","tempo":1.047,"tr":1,"temper":"martial","attempt":0},
  "去卑": {"family":"steppe","motif":"6:1.5> 1':0.5 6:1 1':1 | 2':1 5:1 6:2 |","lead":"reed","answer":"pluck","tempo":1.046,"tr":-2,"temper":"martial","attempt":0},
  "刘豹": {"family":"steppe","motif":"2':1.5> 3':0.5 2':1 1':1 | 6:1 6:3 |","lead":"brass1","answer":"pluck","tempo":1.023,"tr":-2,"temper":"martial","attempt":0},
  "拓跋力微": {"family":"steppe","motif":"6:0.75> 3:0.25 2:1 3:2 | 5:1 6:1 6:2 |","lead":"bow","answer":"pluck","tempo":1.047,"tr":-2,"temper":"martial","attempt":0},
  "童格罗伽": {"family":"oasis","motif":"5:1 #4:1 5:2 | 6:1 #4:1 1:1 5:1 |","lead":"flute","answer":"pluck","tempo":0.998,"tr":1,"temper":"statesman","attempt":2},
  "陀阇迦": {"family":"oasis","motif":"2:1 1:1 7,:2 | 6,:1 #4,:1 2:1 1:1 |","lead":"pluck","answer":"flute","tempo":1.012,"tr":-1,"temper":"statesman","attempt":0},
  "贝比耶": {"family":"oasis","motif":"7:1 #4:1 5:2 | #4:1 5:3 |","lead":"pluck","answer":"flute","tempo":0.991,"tr":2,"temper":"statesman","attempt":0},
  "安国": {"family":"oasis","motif":"6,:1> 6,:1 6,:0.5 7,:0.5 2:1 | #4:0.5 5:0.5 #4:1 6:2 |","lead":"brass1","answer":"pluck","tempo":1.033,"tr":1,"temper":"martial","attempt":0},
  "和得": {"family":"oasis","motif":"6:1> 2':0.5 #4:0.5 3:1 #4:1 | 5:0.5 2:0.5 5:1 6:2 |","lead":"bow","answer":"pluck","tempo":1.058,"tr":-2,"temper":"martial","attempt":0},
  "阿罗多": {"family":"oasis","motif":"1:1> 5,:0.5 6,:0.5 1:1 6,:1 | #4,:1 3:1 1':2 |","lead":"brass1","answer":"pluck","tempo":1.047,"tr":0,"temper":"martial","attempt":0},
  "壹多杂": {"family":"oasis","motif":"7:1 6:1 7:1 1':1 | 3':1 1':1 6:1 6:1 |","lead":"pluck","answer":"flute","tempo":1.012,"tr":2,"temper":"statesman","attempt":0},
  "张恭": {"family":"hua","motif":"1':1.5 6:0.5 3':1 5:1 | 1':1 5:3 |","lead":"pluck","answer":"flute","tempo":1.016,"tr":1,"temper":"statesman","attempt":0},
  "士壹": {"family":"hua","motif":"3:0.5 5:0.5 6:1 1':1 6:1 | 2':1 1':1 2':1 1':1 |","lead":"pluck","answer":"flute","tempo":0.988,"tr":-2,"temper":"statesman","attempt":2,"house":"士燮"},
  "士䵋": {"family":"hua","motif":"3:0.5 5:0.5 6:1 1':1 3:1 | 1':1 2':1 3':1 1':1 |","lead":"flute","answer":"pluck","tempo":1.005,"tr":-2,"temper":"statesman","attempt":0,"house":"士燮"},
  "士武": {"family":"hua","motif":"3:0.5 5:0.5 6:1 1':1 1:1 | 2:1.5 6,:0.5 1:2 |","lead":"brass1","answer":"pluck","tempo":1.051,"tr":0,"temper":"martial","attempt":0,"house":"士燮"},
  "儋萌": {"family":"hua","motif":"1':1> 5:0.5 6:0.5 2':1 3':1 | 1':1 3:1 5:2 |","lead":"brass1","answer":"pluck","tempo":1.037,"tr":-1,"temper":"martial","attempt":1},
  "士徽": {"family":"hua","motif":"1:0.75> 2:0.25 5:1 1':2 | 2':0.5 6:0.5 5:1 1:2 |","lead":"bow","answer":"pluck","tempo":1.035,"tr":1,"temper":"martial","attempt":1},
  "士匡": {"family":"hua","motif":"2:1 3:0.5 2:0.5 1:2~ | 6,:2 1:2 |","lead":"flute2","answer":"pluck","tempo":0.975,"tr":-1,"temper":"scholar","attempt":0},
  "程秉": {"family":"hua","motif":"6:1.5 1':0.5 2':1 3':1 | 5:1 1:1 6:2~ |","lead":"flute","answer":"pluck","tempo":0.979,"tr":0,"temper":"scholar","attempt":0},
  "薛综": {"family":"hua","motif":"2':1 3':1 5:1 6:1 | 1':2 6:2 |","lead":"bow","answer":"pluck","tempo":1.013,"tr":2,"temper":"statesman","attempt":0},
  "许靖": {"family":"hua","motif":"2:1 3:1 5:1 6:1 | 5:1 1':3 |","lead":"bow","answer":"pluck","tempo":1.003,"tr":-2,"temper":"statesman","attempt":0},
  "袁徽": {"family":"hua","motif":"5:1.5 6:0.5 1':1 3':1 | 2':2~ 5:2 |","lead":"flute","answer":"pluck","tempo":0.941,"tr":2,"temper":"scholar","attempt":3},
  "番苗": {"family":"hua","motif":"2':0.75> 3':0.25 6:1 3:2 | 1:1.5 6,:0.5 6:2 |","lead":"brass1","answer":"pluck","tempo":1.057,"tr":1,"temper":"martial","attempt":0},
  "李进": {"family":"hua","motif":"1':2 3:1 5:1 | 3:1 6:3 |","lead":"pluck","answer":"flute","tempo":0.994,"tr":0,"temper":"statesman","attempt":0},
  "桓晔": {"family":"hua","motif":"5:2 3:1 2:1 | 1:1 5:3~ |","lead":"flute","answer":"pluck","tempo":0.972,"tr":2,"temper":"scholar","attempt":1},
  "朱符": {"family":"hua","motif":"3:1.5 5:0.5 6:1 5:1 | 6:1 1':1 2':2~ |","lead":"pluck4","answer":"flute","tempo":0.98,"tr":1,"temper":"scholar","attempt":1},
  "史璜": {"family":"hua","motif":"1':1.5 5:0.5 6:1 2':1 | 1':1 6:1 6:2 |","lead":"flute","answer":"pluck","tempo":1.003,"tr":0,"temper":"statesman","attempt":0},
  "刘彦": {"family":"hua","motif":"2:1> 1:1 3:0.5 2:0.5 1:1 | 3:1 2:3 |","lead":"brass1","answer":"pluck","tempo":1.029,"tr":-1,"temper":"martial","attempt":0},
  "虞褒": {"family":"hua","motif":"6,:0.75> 2:0.25 3:1 5:2 | 1:0.5 6,:0.5 3:1 6:2 |","lead":"reed","answer":"pluck","tempo":1.034,"tr":0,"temper":"martial","attempt":2},
  "张津": {"family":"hua","motif":"2':1.5> 5:0.5 6:1 1':1 | 5:0.5 3:0.5 2:1 6:2 |","lead":"reed","answer":"pluck","tempo":1.047,"tr":1,"temper":"martial","attempt":0},
  "区景": {"family":"hua","motif":"1:0.75> 5:0.25 1:1 2:2 | 6:1.5 5:0.5 1:2 |","lead":"reed","answer":"pluck","tempo":1.049,"tr":0,"temper":"martial","attempt":0},
  "吴巨": {"family":"hua","motif":"6,:1.5> 3:0.5 2:1 6,:1 | 2:0.5 5:0.5 1:1 6:2 |","lead":"reed","answer":"pluck","tempo":1.053,"tr":-1,"temper":"martial","attempt":0},
  "赖恭": {"family":"hua","motif":"6:1 1':1 5:1 6:1 | 5:2 5:2 |","lead":"flute","answer":"pluck","tempo":1.003,"tr":0,"temper":"statesman","attempt":0},
  "牟子": {"family":"hua","motif":"2:2~ 3:1 5:1 | 6:0.5 1':0.5 2':1 1':2 |","lead":"pluck4","answer":"flute","tempo":0.945,"tr":2,"temper":"scholar","attempt":1},
  "刘熙": {"family":"hua","motif":"2':1.5 3':0.5 5:1 6:1 | 5:2~ 6:2 |","lead":"flute","answer":"pluck","tempo":0.959,"tr":0,"temper":"scholar","attempt":0},
  "许慈": {"family":"hua","motif":"2':1.5 3':0.5 5:1 1':1 | 3':0.5 2':0.5 3':1 6:2~ |","lead":"flute2","answer":"pluck","tempo":0.971,"tr":0,"temper":"scholar","attempt":1},
  "步骘": {"family":"hua","motif":"2':1 5:0.5 3:0.5 5:2~ | 3:0.5 5:0.5 2:1 6:2 |","lead":"flute","answer":"pluck","tempo":0.941,"tr":-1,"temper":"scholar","attempt":1},
  "吕岱": {"family":"hua","motif":"3:1.5 2:0.5 5:1 6:1 | 5:2 1:2 |","lead":"flute","answer":"pluck","tempo":1.003,"tr":-1,"temper":"statesman","attempt":0},
  "混盘况": {"family":"nanhai","motif":"1':1 2':1 1':1 6:0.5 5:0.5 | 6:2~ 5:2 |","lead":"pluck4","answer":"flute","tempo":0.967,"tr":1,"temper":"scholar","attempt":1},
  "盘盘": {"family":"nanhai","motif":"6:2 2:1 5:1 | 2':2 6:2 |","lead":"bow","answer":"pluck","tempo":1.001,"tr":1,"temper":"statesman","attempt":0},
  "范师蔓": {"family":"nanhai","motif":"1:1.5> 5,:0.5 3:1 2:1 | 3:1 1:3 |","lead":"bow","answer":"pluck","tempo":1.022,"tr":-1,"temper":"martial","attempt":0},
  "范金生": {"family":"nanhai","motif":"2':1.5> 6:0.5 2:1 3:1 | 5:1.5 3:0.5 6:2 |","lead":"reed","answer":"pluck","tempo":1.035,"tr":-2,"temper":"martial","attempt":0},
  "范旃": {"family":"nanhai","motif":"5,:1> 6,:0.5 2:0.5 5,:1 5,:1 | 5,:0.5 5,:0.5 5,:1 5:2 |","lead":"bow","answer":"pluck","tempo":1.035,"tr":-1,"temper":"martial","attempt":1},
  "苏物": {"family":"nanhai","motif":"1':2~ 2':1 3':1 | 5:0.5 3:0.5 2:1 6:2 |","lead":"flute","answer":"pluck","tempo":0.976,"tr":-2,"temper":"scholar","attempt":1},
  "波调": {"family":"indic","motif":"3:1.5 #4:0.5 3:1 5:1 | 3:2 1:2 |","lead":"flute","answer":"pluck","tempo":1.018,"tr":1,"temper":"statesman","attempt":0},
  "迦腻色伽": {"family":"indic","motif":"6:1.5 5:0.5 6:1 5:1 | 1':1 3':1 5:2 |","lead":"pluck","answer":"flute","tempo":0.998,"tr":-1,"temper":"statesman","attempt":0},
  "鲁德拉辛哈": {"family":"indic","motif":"1':1 2':1 3':1 #4:1 | 3:2 6:2 |","lead":"pluck","answer":"flute","tempo":1.019,"tr":0,"temper":"statesman","attempt":1},
  "吉瓦达曼": {"family":"indic","motif":"1:1.5> 6,:0.5 #4,:1 3:1 | 2:1 1:3 |","lead":"bow","answer":"pluck","tempo":1.035,"tr":-1,"temper":"martial","attempt":0},
  "鲁德拉塞纳": {"family":"indic","motif":"6:1 5:1 6:2 | 5:1 6:3 |","lead":"flute","answer":"pluck","tempo":0.989,"tr":-2,"temper":"statesman","attempt":1},
  "奥斯罗埃斯": {"family":"persia","motif":"1:0.75> 6,:0.25 7,:1 1:2 | 7,:1.5 2:0.5 1:2 |","lead":"bow","answer":"pluck","tempo":1.057,"tr":-2,"temper":"martial","attempt":0},
  "瓦加尔什": {"family":"persia","motif":"6:1> 3:1 6:0.5 4:0.5 5:1 | 1':0.5 7:0.5 6:1 6:2 |","lead":"brass1","answer":"pluck","tempo":1.023,"tr":2,"temper":"martial","attempt":1},
  "霍斯罗夫": {"family":"persia","motif":"6,:1> 6,:0.5 7,:0.5 6,:1 7,:1 | 1:1 7,:1 6:2 |","lead":"reed","answer":"pluck","tempo":1.021,"tr":-2,"temper":"martial","attempt":0},
  "帕佩克": {"family":"persia","motif":"5:1 6:0.5 2':0.5 3':2~ | 4:1 1:1 5:2 |","lead":"pluck4","answer":"flute","tempo":0.973,"tr":-2,"temper":"scholar","attempt":1},
  "提里": {"family":"persia","motif":"6,:1.5> 6,:0.5 7,:1 2:1 | 1:1.5 2:0.5 6:2 |","lead":"bow","answer":"pluck","tempo":1.039,"tr":0,"temper":"martial","attempt":0},
  "巴拉什": {"family":"persia","motif":"7:1 1':1 4:2 | 5:1 6:3 |","lead":"pluck","answer":"flute","tempo":0.99,"tr":1,"temper":"statesman","attempt":0},
  "阿尔达班": {"family":"persia","motif":"1':0.75> 2':0.25 4:1 5:2 | 1':1.5 3':0.5 6:2 |","lead":"bow","answer":"pluck","tempo":1.022,"tr":-1,"temper":"martial","attempt":0},
  "霍瓦萨克": {"family":"persia","motif":"1:1 2:1 1:1 6,:1 | 7,:2 1:2 |","lead":"flute","answer":"pluck","tempo":1.007,"tr":1,"temper":"statesman","attempt":1},
  "梯里达底": {"family":"persia","motif":"6,:1> 6,:1 7,:0.5 6,:0.5 6,:1 | 6,:1 6:3 |","lead":"reed","answer":"pluck","tempo":1.045,"tr":-2,"temper":"martial","attempt":0},
  "阿尔达希尔": {"family":"persia","motif":"1:1 7,:0.5 6,:0.5 5,:2~ | 6,:1 5,:1 1:2 |","lead":"pluck4","answer":"flute","tempo":0.942,"tr":-1,"temper":"scholar","attempt":0},
  "沙普尔": {"family":"persia","motif":"1:0.5> 2:0.5 3:1 6:1.5 7:0.5 | 5:1 1:3 |","lead":"brass1","answer":"pluck","tempo":1.021,"tr":-1,"temper":"martial","attempt":0},
  "萨珊": {"family":"persia","motif":"6:1.5 5:0.5 6:1 7:1 | 6:0.5 5:0.5 4:1 6:2~ |","lead":"pluck4","answer":"flute","tempo":0.966,"tr":0,"temper":"scholar","attempt":4},
  "阿布萨米亚": {"family":"arabia","motif":"1:1> 2:0.5 3:0.5 7,:1 2:1 | 1:1.5 2:0.5 1:2 |","lead":"reed","answer":"pluck","tempo":1.029,"tr":-2,"temper":"martial","attempt":1},
  "萨纳特鲁克": {"family":"arabia","motif":"7:0.75> 1':0.25 7:1 3':2 | 4:1.5 6:0.5 5:2 |","lead":"brass1","answer":"pluck","tempo":1.04,"tr":-2,"temper":"martial","attempt":0},
  "巴戴桑": {"family":"arabia","motif":"2:1 3:1 4:1 5:0.5 6:0.5 | 5:1 1':3~ |","lead":"flute","answer":"pluck","tempo":0.954,"tr":2,"temper":"scholar","attempt":0},
  "哈莫尼乌斯": {"family":"arabia","motif":"3:1 4:1 1:1 2:0.5 3:0.5 | 2:1 1:3~ |","lead":"pluck4","answer":"flute","tempo":0.949,"tr":-1,"temper":"scholar","attempt":0},
  "列夫": {"family":"persia","motif":"6:1.5 5:0.5 6:1 7:1 | 1':1 2':1 1':1 5:1 |","lead":"pluck","answer":"flute","tempo":0.99,"tr":-1,"temper":"statesman","attempt":0},
  "瓦切": {"family":"persia","motif":"6,:0.5> 6,:0.5 6,:1 1:1.5 2:0.5 | 5:0.5 7:0.5 6:1 6:2 |","lead":"brass1","answer":"pluck","tempo":1.057,"tr":0,"temper":"martial","attempt":0},
  "阿勒汗": {"family":"arabia","motif":"2:1 1:0.5 7,:0.5 1:2~ | 7,:2 1:2 |","lead":"flute","answer":"pluck","tempo":0.954,"tr":0,"temper":"scholar","attempt":2},
  "沙伊鲁姆": {"family":"arabia","motif":"3:1.5> 4:0.5 5:1 6:1 | 4:1.5 2:0.5 1:2 |","lead":"bow","answer":"pluck","tempo":1.053,"tr":0,"temper":"martial","attempt":0},
  "塔兰": {"family":"arabia","motif":"7:0.75> 1':0.25 2':1 4:2 | 5:1 3:1 5:2 |","lead":"brass1","answer":"pluck","tempo":1.05,"tr":-1,"temper":"martial","attempt":0},
  "伊勒阿兹": {"family":"arabia","motif":"5:1.5> 4:0.5 5:1 7:1 | 4:0.5 3:0.5 2:1 5:2 |","lead":"bow","answer":"pluck","tempo":1.026,"tr":-1,"temper":"martial","attempt":1},
  "贝加特": {"family":"nile","motif":"1:1> 3:1 4:0.5 6:0.5 7:1 | 1':0.5 5:0.5 6:1 1':2 |","lead":"bow","answer":"pluck","tempo":1.034,"tr":0,"temper":"martial","attempt":0},
  "克里安德": {"family":"roman","motif":"7:1.5 1':0.5 2':1 1':1 | 7:2~ 6:2 |","lead":"pluck4","answer":"flute","tempo":0.973,"tr":2,"temper":"scholar","attempt":0},
  "佩蒂纳克斯": {"family":"roman","motif":"4:1 5:1 4:1 5:1 | 6:1 3:1 2:1 2:1 |","lead":"bow","answer":"pluck","tempo":0.968,"tr":1,"temper":"statesman","attempt":1},
  "莱图斯": {"family":"roman","motif":"3:2~ 2:1 1:1 | 7,:1 1:1 2:2 |","lead":"flute2","answer":"pluck","tempo":0.973,"tr":0,"temper":"scholar","attempt":0},
  "埃克莱图斯": {"family":"roman","motif":"6:2~ 5:1 1':1 | 3':1 2':1 6:2 |","lead":"flute2","answer":"pluck","tempo":0.968,"tr":-1,"temper":"scholar","attempt":0},
  "玛琪亚": {"family":"roman","motif":"2:1 3:0.5^ 4:0.5 5:2~ | 6:0.5 5:0.5 2:1 2:2 |","lead":"pluck4","answer":"flute","tempo":0.968,"tr":1,"temper":"scholar","attempt":0},
  "塞维鲁": {"family":"roman","motif":"6:1 1':1 6:1 7:0.5 1':0.5 | 4:0.5 3:0.5 4:1 6:2~ |","lead":"pluck4","answer":"flute","tempo":0.944,"tr":2,"temper":"scholar","attempt":0},
  "多姆娜": {"family":"roman","motif":"4:2~ 2:1^ 7,:1 | 6,:0.5 7,:0.5 3:1 2:2 |","lead":"pluck4","answer":"flute","tempo":0.961,"tr":1,"temper":"scholar","attempt":0},
  "尤·莱图斯": {"family":"roman","motif":"6:0.5> 7:0.5 2':1 6:1.5 3:0.5 | 1:1 6:3 |","lead":"reed","answer":"pluck","tempo":1.041,"tr":1,"temper":"martial","attempt":0},
  "尼格尔": {"family":"roman","motif":"6,:1> 7,:1 6,:0.5 6,:0.5 7,:1 | 1:0.5 7,:0.5 6,:1 6:2 |","lead":"bow","answer":"pluck","tempo":0.993,"tr":1,"temper":"martial","attempt":1},
  "阿塞利乌斯": {"family":"roman","motif":"3:1.5 2:0.5 3:1 4:1 | 3:1 4:1 2:2 |","lead":"flute","answer":"pluck","tempo":0.995,"tr":1,"temper":"statesman","attempt":0},
  "阿尔拜努斯": {"family":"roman","motif":"6,:0.5> 7,:0.5 1:1 2:1.5 4:0.5 | 3:1.5 4:0.5 6:2 |","lead":"reed","answer":"pluck","tempo":1.056,"tr":0,"temper":"martial","attempt":0},
  "尤利安努斯": {"family":"roman","motif":"2:1 5:1 4:1 3:1 | 1:2 2:2 |","lead":"flute","answer":"pluck","tempo":0.959,"tr":2,"temper":"statesman","attempt":0},
  "阿努利努斯": {"family":"roman","motif":"4:1> 7:0.5 6:0.5 5:1 3:1 | 7,:1 2:3 |","lead":"bow","answer":"pluck","tempo":1.04,"tr":-1,"temper":"martial","attempt":0},
  "坎迪杜斯": {"family":"roman","motif":"2:1> 6,:1 1:0.5 3:0.5 2:1 | 1:0.5 6,:0.5 7,:1 2:2 |","lead":"reed","answer":"pluck","tempo":1.037,"tr":1,"temper":"martial","attempt":0},
  "卢普斯": {"family":"roman","motif":"6:1.5 7:0.5 1':1 2':1 | 1':1 6:3 |","lead":"bow","answer":"pluck","tempo":0.998,"tr":2,"temper":"statesman","attempt":0},
  "普登斯": {"family":"roman","motif":"7:1 6:1 5:1 7:1 | 1':1 7:1 1':1 6:1 |","lead":"bow","answer":"pluck","tempo":1.02,"tr":2,"temper":"statesman","attempt":0},
  "马克西穆斯": {"family":"roman","motif":"6:1 7:0.5 1':0.5 2':2~ | 5:2 6:2 |","lead":"flute","answer":"pluck","tempo":0.973,"tr":-1,"temper":"scholar","attempt":0},
  "奇洛": {"family":"roman","motif":"7:1 1':1 7:1 6:1 | 7:1 6:1 6:2 |","lead":"bow","answer":"pluck","tempo":0.996,"tr":-1,"temper":"statesman","attempt":2},
  "卡斯图斯": {"family":"roman","motif":"6:1.5> 2':0.5 1':1 7:1 | 6:0.5 1':0.5 7:1 6:2 |","lead":"bow","answer":"pluck","tempo":1.021,"tr":2,"temper":"martial","attempt":0},
  "提尼乌斯": {"family":"roman","motif":"1':1 2':1 3':1 6:1 | 5:1 6:1 6:2 |","lead":"pluck","answer":"flute","tempo":1.009,"tr":-1,"temper":"statesman","attempt":1},
  "鲁弗斯": {"family":"roman","motif":"6:1 7:1 4:2 | 7:1 1':1 7:1 6:1 |","lead":"pluck","answer":"flute","tempo":1.002,"tr":-1,"temper":"statesman","attempt":0},
  "奥盖卢": {"family":"arabia","motif":"6:0.5> 7:0.5 5:1 2:1.5 1:0.5 | 6,:0.5 7,:0.5 1:1 6:2 |","lead":"reed","answer":"pluck","tempo":1.051,"tr":0,"temper":"martial","attempt":0},
  "卡拉卡拉": {"family":"roman","motif":"1':1.5> 2':0.5 1':1 7:1 | 1':1 6:3 |","lead":"brass1","answer":"pluck","tempo":1.03,"tr":0,"temper":"martial","attempt":0},
  "盖塔": {"family":"roman","motif":"3:2 7,:1 6,:1 | 7,:1 6,:1 1:2 |","lead":"pluck","answer":"flute","tempo":1.014,"tr":1,"temper":"statesman","attempt":1},
  "马克里努斯": {"family":"roman","motif":"6:1 5:1 7:2 | 6:1 3:1 6:2 |","lead":"bow","answer":"pluck","tempo":1.004,"tr":2,"temper":"statesman","attempt":1},
  "普劳提安": {"family":"roman","motif":"6:1 7:0.5 4:0.5 5:2~ | 6:2 6:2 |","lead":"flute","answer":"pluck","tempo":0.956,"tr":0,"temper":"scholar","attempt":0},
  "盖伦": {"family":"roman","motif":"3:2 2:1 1:1 | 6,:1 1:3~ |","lead":"flute2","answer":"pluck","tempo":0.912,"tr":0,"temper":"scholar","attempt":0},
  "帕比尼安": {"family":"roman","motif":"7:1 1':1 6:2 | 7:1 1':1 6:2 |","lead":"pluck","answer":"flute","tempo":1.018,"tr":-1,"temper":"statesman","attempt":0},
  "乌尔比安": {"family":"roman","motif":"3:1 2:1 3:2 | 4:1 5:1 1:2 |","lead":"flute","answer":"pluck","tempo":0.987,"tr":-1,"temper":"statesman","attempt":0},
  "狄奥": {"family":"roman","motif":"2:1.5 3:0.5 4:1 3:1 | 2:2~ 1:2 |","lead":"pluck4","answer":"flute","tempo":0.949,"tr":-2,"temper":"scholar","attempt":0},
  "马克西明": {"family":"roman","motif":"1':0.75> 7:0.25 4:1 7:2 | 1':0.5 7:0.5 6:1 6:2 |","lead":"bow","answer":"pluck","tempo":1.043,"tr":0,"temper":"martial","attempt":0},
  "戈尔迪安": {"family":"roman","motif":"6:1 7:1 6:1 7:1 | 2':1 1':1 5:2 |","lead":"flute","answer":"pluck","tempo":1.019,"tr":-2,"temper":"statesman","attempt":0},
  "德西乌斯": {"family":"roman","motif":"6,:0.5> 6,:0.5 2:1 1:1.5 7,:0.5 | 6,:1 6,:1 6:2 |","lead":"bow","answer":"pluck","tempo":1.038,"tr":1,"temper":"martial","attempt":0},
  "菲利普": {"family":"arabia","motif":"6:1 7:1 4:1 5:0.5 1':0.5 | 5:0.5 4:0.5 3:1 5:2~ |","lead":"flute","answer":"pluck","tempo":0.961,"tr":2,"temper":"scholar","attempt":4},
  "瓦勒良": {"family":"roman","motif":"3:2 7,:1 1:1 | 5,:2 1:2 |","lead":"flute","answer":"pluck","tempo":1.011,"tr":-2,"temper":"statesman","attempt":1},
  "玛伊莎": {"family":"roman","motif":"1:2~ 7,:1^ 3:1 | 4:0.5 5:0.5 4:1 1:2 |","lead":"pluck4","answer":"flute","tempo":0.978,"tr":-2,"temper":"scholar","attempt":0},
  "庞培亚努斯": {"family":"roman","motif":"1':1 7:1 4:2 | 1:1 7,:1 6:2 |","lead":"bow","answer":"pluck","tempo":0.981,"tr":-2,"temper":"statesman","attempt":0},
  "纳尔奇苏斯": {"family":"roman","motif":"1':1> 2':1 6:0.5 5:0.5 4:1 | 3:0.5 2:0.5 1:1 6:2 |","lead":"brass1","answer":"pluck","tempo":1.056,"tr":-1,"temper":"martial","attempt":0},
  "富尔提乌斯": {"family":"north","motif":"1':0.75> 2':0.25 3':1 4:2 | 1:1 2:1 6:2 |","lead":"brass1","answer":"pluck","tempo":1.031,"tr":1,"temper":"martial","attempt":0},
  "伽约博马尔": {"family":"north","motif":"5:1> 4:1 2:0.5 4:0.5 2:1 | 3:1.5 7,:0.5 5:2 |","lead":"bow","answer":"pluck","tempo":1.033,"tr":0,"temper":"martial","attempt":0},
  "阿里奥盖斯": {"family":"north","motif":"1:1.5> 3:0.5 4:1 7:1 | 1':1 1':3 |","lead":"bow","answer":"pluck","tempo":1.048,"tr":1,"temper":"martial","attempt":0},
  "赞提库斯": {"family":"steppe","motif":"6,:1> 6,:1 6,:0.5 6,:0.5 3:1 | 5:1 3:1 6:2 |","lead":"reed","answer":"pluck","tempo":1.028,"tr":-1,"temper":"martial","attempt":0},
  "巴纳达斯普": {"family":"steppe","motif":"6,:0.75> 6,:0.25 6,:1 6,:2 | 1:1 2:1 6:2 |","lead":"brass1","answer":"pluck","tempo":1.057,"tr":2,"temper":"martial","attempt":0},
  "撒罗玛提斯": {"family":"steppe","motif":"1:1.5> 3:0.5 5:1 3:1 | 2:1.5 1:0.5 1:2 |","lead":"reed","answer":"pluck","tempo":1.032,"tr":0,"temper":"martial","attempt":1},
  "雷斯库波": {"family":"steppe","motif":"5,:1.5> 6,:0.5 2:1 3:1 | 5:1 3:1 5:2 |","lead":"reed","answer":"pluck","tempo":1.051,"tr":-1,"temper":"martial","attempt":0},
  "皮耶波鲁斯": {"family":"north","motif":"6:1.5> 2':0.5 3':1 1':1 | 7:1 6:3 |","lead":"bow","answer":"pluck","tempo":1.02,"tr":0,"temper":"martial","attempt":0},
  "老盖塔": {"family":"roman","motif":"6:1 7:1 6:1 2':1 | 6:2 6:2 |","lead":"pluck","answer":"flute","tempo":0.994,"tr":1,"temper":"statesman","attempt":0},
  "阿塔卢斯": {"family":"roman","motif":"4:2~ 3:1 4:1 | 5:0.5 4:0.5 3:1 2:2 |","lead":"flute","answer":"pluck","tempo":0.977,"tr":-2,"temper":"scholar","attempt":0},
  "提·戈尔迪": {"family":"roman","motif":"6:0.75> 1':0.25 2':1 4:2 | 7:1 6:1 6:2 |","lead":"bow","answer":"pluck","tempo":1.032,"tr":1,"temper":"martial","attempt":0},
  "拉尔基安": {"family":"roman","motif":"1':1 4:1 5:1 7:1 | 5:1 6:3 |","lead":"flute","answer":"pluck","tempo":1.019,"tr":2,"temper":"statesman","attempt":1},
  "特伦提安": {"family":"roman","motif":"1':2 4:1 7:1 | 6:1 2':1 6:2 |","lead":"flute","answer":"pluck","tempo":1.015,"tr":2,"temper":"statesman","attempt":0},
  "巴西安": {"family":"arabia","motif":"7:1 1':1 5:1 4:0.5 3:0.5 | 2:2~ 6:2 |","lead":"flute2","answer":"pluck","tempo":0.958,"tr":0,"temper":"scholar","attempt":0},
  "格拉图斯": {"family":"roman","motif":"2:1.5> 4:0.5 5:1 3:1 | 5:0.5 1':0.5 2':1 2':2 |","lead":"bow","answer":"pluck","tempo":1.04,"tr":0,"temper":"martial","attempt":1},
  "苏尔皮基安": {"family":"roman","motif":"5:1 6:1 4:1 5:1 | 7:2 5:2 |","lead":"pluck","answer":"flute","tempo":1.017,"tr":2,"temper":"statesman","attempt":1},
  "尤维纳利斯": {"family":"roman","motif":"1:1.5 7,:0.5 1:1 2:1 | 3:1 1:3~ |","lead":"pluck4","answer":"flute","tempo":0.943,"tr":0,"temper":"scholar","attempt":1},
  "维图里乌斯": {"family":"roman","motif":"1:1.5 7,:0.5 1:1 2:1 | 5:1 4:1 3:1 1:1 |","lead":"pluck","answer":"flute","tempo":0.985,"tr":2,"temper":"statesman","attempt":0},
  "拉特兰": {"family":"roman","motif":"3:0.75> 6:0.25 4:1 5:2 | 4:0.5 3:0.5 2:1 1':2 |","lead":"reed","answer":"pluck","tempo":1.029,"tr":-2,"temper":"martial","attempt":0},
  "普里斯克": {"family":"roman","motif":"5:1 6:1 5:1 6:0.5 5:0.5 | 4:2~ 5:2 |","lead":"flute2","answer":"pluck","tempo":0.974,"tr":2,"temper":"scholar","attempt":1},
  "努梅里安": {"family":"roman","motif":"7:1.5 1':0.5 7:1 1':1 | 4:1 3:1 5:2~ |","lead":"pluck4","answer":"flute","tempo":0.965,"tr":1,"temper":"scholar","attempt":1},
  "布拉": {"family":"roman","motif":"2:1 1:1 3:1 5:0.5 2:0.5 | 3:1 5:1 1:2~ |","lead":"pluck4","answer":"flute","tempo":0.959,"tr":1,"temper":"scholar","attempt":1},
  "保罗": {"family":"roman","motif":"3:1 4:1 5:1 6:0.5 7:0.5 | 6:0.5 1':0.5 7:1 1':2~ |","lead":"flute2","answer":"pluck","tempo":0.942,"tr":-2,"temper":"scholar","attempt":1},
  "阿维图斯": {"family":"roman","motif":"6:1.5 5:0.5 7:1 1':1 | 7:1 5:3 |","lead":"flute","answer":"pluck","tempo":0.991,"tr":0,"temper":"statesman","attempt":0},
  "索埃米亚斯": {"family":"roman","motif":"7:2~ 1':1^ 7:1 | 1':1 2':1 6:2 |","lead":"flute2","answer":"pluck","tempo":0.97,"tr":1,"temper":"scholar","attempt":0},
  "马梅亚": {"family":"roman","motif":"3:1 4:0.5^ 3:0.5 4:2~ | 6:1 5:1 1':2 |","lead":"flute2","answer":"pluck","tempo":0.959,"tr":-1,"temper":"scholar","attempt":0},
  "瓦里乌斯": {"family":"roman","motif":"1:1.5 7,:0.5 6,:1 1:1 | 7,:1 1:3 |","lead":"pluck","answer":"flute","tempo":1.019,"tr":-1,"temper":"statesman","attempt":0},
  "普皮恩努斯": {"family":"roman","motif":"1':1 3':1 4:2 | 5:1 6:1 6:2 |","lead":"bow","answer":"pluck","tempo":1.018,"tr":2,"temper":"statesman","attempt":3},
  "巴尔比努斯": {"family":"roman","motif":"7:1.5 6:0.5 5:1 1':1 | 2':1 3':1 5:2 |","lead":"pluck","answer":"flute","tempo":1.003,"tr":-2,"temper":"statesman","attempt":2},
  "提梅西修": {"family":"roman","motif":"1':2 7:1 1':1 | 7:1 6:3~ |","lead":"pluck4","answer":"flute","tempo":0.962,"tr":0,"temper":"scholar","attempt":0},
  "阿德文图斯": {"family":"roman","motif":"1:0.75> 2:0.25 5:1 1':2 | 6:1 7:1 1':2 |","lead":"brass1","answer":"pluck","tempo":1.022,"tr":0,"temper":"martial","attempt":0},
  "塞内西奥": {"family":"roman","motif":"6:1 3:1 2:2 | 1:2 6:2 |","lead":"pluck","answer":"flute","tempo":0.995,"tr":0,"temper":"statesman","attempt":0},
  "阿尼修斯": {"family":"roman","motif":"6:1.5 2':0.5 3':1 2':1 | 1':1 3':1 2':1 5:1 |","lead":"bow","answer":"pluck","tempo":0.98,"tr":-2,"temper":"statesman","attempt":0},
  "马克西米安": {"family":"roman","motif":"1':1> 3':1 5:0.5 6:0.5 3:1 | 1:1 3:1 6:2 |","lead":"reed","answer":"pluck","tempo":1.049,"tr":2,"temper":"martial","attempt":0},
  "科马宗": {"family":"roman","motif":"1':1 2':1 1':1 3':0.5 7:0.5 | 1':2~ 6:2 |","lead":"flute2","answer":"pluck","tempo":0.956,"tr":1,"temper":"scholar","attempt":1},
  "爱任纽": {"family":"roman","motif":"6:1 5:0.5 6:0.5 5:2~ | 6:0.5 7:0.5 6:1 5:2 |","lead":"flute2","answer":"pluck","tempo":0.935,"tr":2,"temper":"scholar","attempt":0},
  "德尔图良": {"family":"roman","motif":"7:1 6:1 5:1 4:0.5 3:0.5 | 2:1 1:1 5:2~ |","lead":"pluck4","answer":"flute","tempo":0.941,"tr":0,"temper":"scholar","attempt":1},
  "革利免": {"family":"roman","motif":"1:1 2:0.5 1:0.5 3:2~ | 4:0.5 3:0.5 4:1 1:2 |","lead":"flute2","answer":"pluck","tempo":0.949,"tr":1,"temper":"scholar","attempt":0},
  "奥利金": {"family":"roman","motif":"6:1 7:1 1':1 7:0.5 1':0.5 | 7:0.5 1':0.5 7:1 5:2~ |","lead":"pluck4","answer":"flute","tempo":0.946,"tr":-2,"temper":"scholar","attempt":1},
  "犹大亲王": {"family":"arabia","motif":"5:1.5 6:0.5 7:1 1':1 | 7:2~ 5:2 |","lead":"pluck4","answer":"flute","tempo":0.95,"tr":-1,"temper":"scholar","attempt":1},
  "卡纳尔塔": {"family":"arabia","motif":"5,:1> 7,:1 6,:0.5 5,:0.5 5,:1 | 7,:1 5:3 |","lead":"reed","answer":"pluck","tempo":1.055,"tr":2,"temper":"martial","attempt":0},
  "乌克梅特": {"family":"arabia","motif":"1':1> 4:1 7:0.5 1':0.5 7:1 | 4:1 6:1 6:2 |","lead":"reed","answer":"pluck","tempo":1.035,"tr":1,"temper":"martial","attempt":0},
  "劳斯": {"family":"north","motif":"6:0.75> 2':0.25 1':1 6:2 | 2':1.5 7:0.5 6:2 |","lead":"reed","answer":"pluck","tempo":1.037,"tr":1,"temper":"martial","attempt":1},
  "拉普图斯": {"family":"north","motif":"1:1.5> 2:0.5 1:1 4:1 | 3:1 4:1 1':2 |","lead":"bow","answer":"pluck","tempo":1.043,"tr":1,"temper":"martial","attempt":0},
  "阿尔特": {"family":"north","motif":"5,:1> 5,:1 1:0.5 2:0.5 7,:1 | 2:0.5 7,:0.5 1:1 5:2 |","lead":"bow","answer":"pluck","tempo":1.037,"tr":1,"temper":"martial","attempt":0},
  "欧甘": {"family":"north","motif":"1:0.5> 5,:0.5 6,:1 7,:1.5 1:0.5 | 2:1 1:3 |","lead":"brass1","answer":"pluck","tempo":1.029,"tr":-2,"temper":"martial","attempt":0},
  "麦克康": {"family":"north","motif":"7:1.5> 6:0.5 7:1 3':1 | 5:1.5 4:0.5 5:2 |","lead":"brass1","answer":"pluck","tempo":1.052,"tr":0,"temper":"martial","attempt":0},
  "科马克": {"family":"north","motif":"7:1 6:0.5 7:0.5 3':2~ | 4:0.5 1:0.5 2:1 5:2 |","lead":"flute2","answer":"pluck","tempo":0.972,"tr":-1,"temper":"scholar","attempt":0},
  "芬恩": {"family":"north","motif":"1:1.5> 2:0.5 1:1 4:1 | 3:0.5 1:0.5 5,:1 1:2 |","lead":"bow","answer":"pluck","tempo":1.047,"tr":2,"temper":"martial","attempt":0},
  "纳尔塞": {"family":"persia","motif":"6,:0.5> 6,:0.5 7,:1 2:1.5 5:0.5 | 2:1 6:3 |","lead":"bow","answer":"pluck","tempo":1.027,"tr":0,"temper":"martial","attempt":0},
  "奥罗德斯": {"family":"persia","motif":"1':0.75> 2':0.25 3':1 5:2 | 1':1.5 2':0.5 6:2 |","lead":"reed","answer":"pluck","tempo":1.046,"tr":2,"temper":"martial","attempt":0},
  "阿坦贝洛斯": {"family":"arabia","motif":"7:1.5 6:0.5 5:1 4:1 | 1:2 5:2 |","lead":"pluck","answer":"flute","tempo":0.987,"tr":1,"temper":"statesman","attempt":0},
  "马加": {"family":"arabia","motif":"5,:0.5> 6,:0.5 7,:1 6,:1.5 5,:0.5 | 6,:1 5:3 |","lead":"brass1","answer":"pluck","tempo":1.032,"tr":2,"temper":"martial","attempt":0},
  "帕辛": {"family":"persia","motif":"1':1> 4:0.5 5:0.5 7:1 6:1 | 3:1 6:3 |","lead":"bow","answer":"pluck","tempo":1.043,"tr":-1,"temper":"martial","attempt":0},
  "马努切赫尔": {"family":"persia","motif":"5:1> 6:1 1':0.5 7:0.5 1':1 | 2':1 5:3 |","lead":"reed","answer":"pluck","tempo":1.043,"tr":2,"temper":"martial","attempt":1},
  "达拉": {"family":"persia","motif":"7:0.75> 1':0.25 7:1 1':2 | 2':0.5 1':0.5 2':1 5:2 |","lead":"brass1","answer":"pluck","tempo":1.055,"tr":2,"temper":"martial","attempt":0},
  "罗达格": {"family":"persia","motif":"1':2~ 2':1^ 3':1 | 7:0.5 6:0.5 7:1 6:2 |","lead":"flute2","answer":"pluck","tempo":0.96,"tr":-2,"temper":"scholar","attempt":1},
  "拉比阿": {"family":"arabia","motif":"5:0.5> 6:0.5 7:1 4:1.5 1:0.5 | 3:1 5:3 |","lead":"reed","answer":"pluck","tempo":1.026,"tr":-1,"temper":"martial","attempt":0},
  "耶斯博赫": {"family":"nile","motif":"1:1 7,:1 6,:1 5,:1 | 4,:1 3:1 1:2 |","lead":"flute","answer":"pluck","tempo":1.014,"tr":0,"temper":"statesman","attempt":0},
  "阿曼哈利卡": {"family":"nile","motif":"5:2 2:1^ 3:1 | 4:1 5:3~ |","lead":"flute","answer":"pluck","tempo":0.963,"tr":1,"temper":"scholar","attempt":0},
  "马洛顿": {"family":"nile","motif":"6:1 2':1 5:1 6:1 | 4:1 3:1 5:2 |","lead":"bow","answer":"pluck","tempo":0.992,"tr":1,"temper":"statesman","attempt":2},
  "米赫拉克": {"family":"persia","motif":"1:1> 2:0.5 3:0.5 4:1 1:1 | 6,:1.5 1:0.5 1:2 |","lead":"brass1","answer":"pluck","tempo":1.055,"tr":2,"temper":"martial","attempt":0},
  "沙德沙普尔": {"family":"persia","motif":"6,:1> 6,:1 2:0.5 3:0.5 2:1 | 1:0.5 7,:0.5 1:1 6:2 |","lead":"bow","answer":"pluck","tempo":1.028,"tr":-2,"temper":"martial","attempt":0},
  "瓦拉赫什": {"family":"persia","motif":"1:1> 7,:1 1:0.5 2:0.5 3:1 | 6:1 3:1 1:2 |","lead":"bow","answer":"pluck","tempo":1.044,"tr":2,"temper":"martial","attempt":0},
  "达德温达德": {"family":"persia","motif":"5:2 6:1 2':1 | 1':1 2':1 3':1 5:1 |","lead":"flute","answer":"pluck","tempo":1.005,"tr":1,"temper":"statesman","attempt":1},
  "阿巴尔萨姆": {"family":"persia","motif":"6:1 5:1 1':1 7:1 | 4:2 5:2 |","lead":"bow","answer":"pluck","tempo":0.982,"tr":1,"temper":"statesman","attempt":0},
  "坦萨尔": {"family":"persia","motif":"7:1 6:1 5:1 4:0.5 5:0.5 | 4:2~ 5:2 |","lead":"pluck4","answer":"flute","tempo":0.979,"tr":0,"temper":"scholar","attempt":0},
  "法恩萨珊": {"family":"persia","motif":"6,:1> 6,:0.5 6,:0.5 7,:1 1:1 | 7,:0.5 6,:0.5 7,:1 6:2 |","lead":"brass1","answer":"pluck","tempo":1.027,"tr":-2,"temper":"martial","attempt":0},
  "巴库尔": {"family":"persia","motif":"1:1.5> 2:0.5 3:1 5:1 | 6:0.5 7:0.5 3':1 1':2 |","lead":"bow","answer":"pluck","tempo":1.024,"tr":1,"temper":"martial","attempt":0},
  "小阿布加尔": {"family":"arabia","motif":"5,:0.5> 6,:0.5 7,:1 3:1.5 4:0.5 | 6:0.5 3:0.5 1:1 5:2 |","lead":"reed","answer":"pluck","tempo":1.02,"tr":0,"temper":"martial","attempt":0},
  "帕鲁特": {"family":"arabia","motif":"1:1 2:0.5 6,:0.5 7,:2 | 4,:1 1:3~ |","lead":"flute2","answer":"pluck","tempo":0.956,"tr":1,"temper":"scholar","attempt":1},
  "伊勒沙拉": {"family":"arabia","motif":"7:1> 2':1 4:0.5 5:0.5 6:1 | 7:1.5 4:0.5 5:2 |","lead":"bow","answer":"pluck","tempo":1.026,"tr":-2,"temper":"martial","attempt":0},
  "亚兹勒": {"family":"arabia","motif":"7:1.5> 4:0.5 7:1 6:1 | 2':1 5:3 |","lead":"reed","answer":"pluck","tempo":1.059,"tr":1,"temper":"martial","attempt":0},
  "沙米尔": {"family":"arabia","motif":"1':2~ 2':1 6:1 | 2':0.5 7:0.5 6:1 6:2 |","lead":"pluck4","answer":"flute","tempo":0.967,"tr":1,"temper":"scholar","attempt":1},
  "阿兹巴": {"family":"nile","motif":"6,:1> 7,:1 1:0.5 7,:0.5 1:1 | 4:1 6:3 |","lead":"brass1","answer":"pluck","tempo":1.043,"tr":1,"temper":"martial","attempt":1},
  "加尔马特": {"family":"nile","motif":"6,:0.5> 6,:0.5 7,:1 6,:1.5 2:0.5 | 1:0.5 6,:0.5 1:1 6:2 |","lead":"reed","answer":"pluck","tempo":1.036,"tr":-2,"temper":"martial","attempt":0},
  "塔基达马尼": {"family":"nile","motif":"5:1.5> 6:0.5 5:1 3:1 | 7,:1.5 6,:0.5 5:2 |","lead":"reed","answer":"pluck","tempo":1.021,"tr":-2,"temper":"martial","attempt":0},
  "马沙达赫尔": {"family":"nile","motif":"3:0.5> 5:0.5 6:1 3:1.5 2:0.5 | 5:0.5 4:0.5 3:1 1:2 |","lead":"bow","answer":"pluck","tempo":1.031,"tr":0,"temper":"martial","attempt":0},
  "瓦加马雷加": {"family":"indic","motif":"3:1 7,:1 6,:2 | 7,:1 2:1 #4:1 1:1 |","lead":"flute","answer":"pluck","tempo":1.016,"tr":1,"temper":"statesman","attempt":0},
  "婆湿色伽": {"family":"indic","motif":"6,:0.75> 6,:0.25 7,:1 1:2 | 2:1 6:3 |","lead":"bow","answer":"pluck","tempo":1.04,"tr":2,"temper":"martial","attempt":0},
  "童受": {"family":"indic","motif":"6:2~ 7:1 3':1 | #4:0.5 3:0.5 #4:1 6:2 |","lead":"flute","answer":"pluck","tempo":0.968,"tr":-1,"temper":"scholar","attempt":0},
  "萨蒂亚达曼": {"family":"indic","motif":"3:0.5> 5:0.5 6:1 7:1.5 6:0.5 | 7:1 #4:1 1':2 |","lead":"bow","answer":"pluck","tempo":1.03,"tr":-1,"temper":"martial","attempt":0},
  "鲁德拉布提": {"family":"indic","motif":"3:1.5> 2:0.5 6,:1 5,:1 | #4,:0.5 3:0.5 5:1 1:2 |","lead":"bow","answer":"pluck","tempo":1.057,"tr":1,"temper":"martial","attempt":1},
  "桑伽达曼": {"family":"indic","motif":"3:0.5> 2:0.5 1:1 7,:1.5 2:0.5 | 3:1 1:3 |","lead":"bow","answer":"pluck","tempo":1.043,"tr":-1,"temper":"martial","attempt":0},
  "达摩塞纳": {"family":"indic","motif":"1:1.5> 3:0.5 #4:1 7:1 | 1':1.5 6:0.5 1':2 |","lead":"reed","answer":"pluck","tempo":1.047,"tr":0,"temper":"martial","attempt":0},
  "跋婆瞿波": {"family":"indic","motif":"5:0.5> 6:0.5 2':1 3':1.5 #4:0.5 | 5:1 1':1 5:2 |","lead":"brass1","answer":"pluck","tempo":1.044,"tr":-1,"temper":"martial","attempt":0},
  "婆薮": {"family":"indic","motif":"1:1.5 7,:0.5^ 6,:1 5,:1 | 6,:2 1:2 |","lead":"pluck","answer":"flute","tempo":0.981,"tr":-2,"temper":"statesman","attempt":0},
  "毗阇耶": {"family":"indic","motif":"1:0.75> 7,:0.25 6,:1 5,:2 | 3:0.5 6:0.5 2':1 1':2 |","lead":"reed","answer":"pluck","tempo":1.022,"tr":0,"temper":"martial","attempt":0},
  "旃陀室利": {"family":"indic","motif":"6:1 5:1 6:1 5:1 | 7:1 6:1 6:2 |","lead":"flute","answer":"pluck","tempo":1.013,"tr":-1,"temper":"statesman","attempt":0},
  "普卢马维": {"family":"indic","motif":"5,:1> 6,:0.5 5,:0.5 5,:1 5,:1 | 6,:0.5 7,:0.5 1:1 5:2 |","lead":"brass1","answer":"pluck","tempo":1.029,"tr":-1,"temper":"martial","attempt":0},
  "沙迦塞纳": {"family":"indic","motif":"3:1.5> #4:0.5 3:1 #4:1 | 2:1.5 6,:0.5 1:2 |","lead":"reed","answer":"pluck","tempo":1.049,"tr":-1,"temper":"martial","attempt":0},
  "龙树": {"family":"indic","motif":"1:2~ 2:1 1:1 | #4:1 3:1 1:2 |","lead":"pluck4","answer":"flute","tempo":0.943,"tr":2,"temper":"scholar","attempt":0},
  "昌塔穆拉": {"family":"indic","motif":"5:0.5> 2:0.5 1:1 2:1.5 3:0.5 | #4:1.5 5:0.5 5:2 |","lead":"reed","answer":"pluck","tempo":1.056,"tr":0,"temper":"martial","attempt":1},
  "昌提室利": {"family":"indic","motif":"6:1 5:1^ 6:2 | 7:1 1':1 5:2 |","lead":"flute","answer":"pluck","tempo":1.002,"tr":0,"temper":"statesman","attempt":0},
  "通代曼": {"family":"indic","motif":"5:1> 6:1 7:0.5 #4:0.5 5:1 | 6:1 #4:1 5:2 |","lead":"reed","answer":"pluck","tempo":1.024,"tr":1,"temper":"martial","attempt":0},
  "卡南纳尔": {"family":"indic","motif":"7:1 3':0.5 2':0.5 1':2 | 7:1 5:3~ |","lead":"flute","answer":"pluck","tempo":0.968,"tr":0,"temper":"scholar","attempt":2},
  "内敦切利扬": {"family":"indic","motif":"5:1> 6:0.5 3:0.5 5:1 2:1 | 5:1 6:1 5:2 |","lead":"brass1","answer":"pluck","tempo":1.036,"tr":-1,"temper":"martial","attempt":0},
  "曼古迪": {"family":"indic","motif":"6:1 5:0.5 #4:0.5 6:2~ | 5:1 6:1 5:2 |","lead":"flute2","answer":"pluck","tempo":0.98,"tr":2,"temper":"scholar","attempt":2},
  "纳基拉尔": {"family":"indic","motif":"7:1 3':0.5 6:0.5 7:2~ | 3':1 2':1 5:2 |","lead":"flute","answer":"pluck","tempo":0.94,"tr":-2,"temper":"scholar","attempt":1},
  "森古图万": {"family":"indic","motif":"5:1.5> #4:0.5 1:1 7,:1 | 1:1 5:3 |","lead":"reed","answer":"pluck","tempo":1.049,"tr":2,"temper":"martial","attempt":0},
  "曼塔兰": {"family":"indic","motif":"1:0.5> 2:0.5 #4:1 6:1.5 1':0.5 | 2':1 1':3 |","lead":"brass1","answer":"pluck","tempo":1.058,"tr":0,"temper":"martial","attempt":0},
  "伊兰戈": {"family":"indic","motif":"3:1 2:1 3:1 1:0.5 2:0.5 | 1:1 2:1 1:2~ |","lead":"pluck4","answer":"flute","tempo":0.972,"tr":-1,"temper":"scholar","attempt":0},
  "室利那伽": {"family":"indic","motif":"1:0.75> 7,:0.25 6,:1 7,:2 | #4,:1 2:1 1:2 |","lead":"bow","answer":"pluck","tempo":1.034,"tr":-1,"temper":"martial","attempt":0},
  "执法帝须": {"family":"indic","motif":"2:1 3:1 #4:1 7:1 | 1':1 3':1 2':1 1':1 |","lead":"bow","answer":"pluck","tempo":1.005,"tr":1,"temper":"statesman","attempt":0},
  "无畏那伽": {"family":"indic","motif":"7:1> #4:1 6:0.5 #4:0.5 7:1 | 6:1 5:3 |","lead":"reed","answer":"pluck","tempo":1.025,"tr":-1,"temper":"martial","attempt":0},
  "迦毗罗": {"family":"indic","motif":"1:1 7,:1 3:1 7,:1 | 6,:2 1:2 |","lead":"pluck","answer":"flute","tempo":1.012,"tr":-2,"temper":"statesman","attempt":1},
  "提婆": {"family":"indic","motif":"7:2~ 1':1 7:1 | 6:0.5 5:0.5 6:1 6:2 |","lead":"flute2","answer":"pluck","tempo":0.968,"tr":0,"temper":"scholar","attempt":1},
  "米拉塔赫马": {"family":"persia","motif":"1':0.75> 2':0.25 3':1 5:2 | 4:1.5 1:0.5 6:2 |","lead":"bow","answer":"pluck","tempo":1.026,"tr":-1,"temper":"martial","attempt":1},
  "科扎纳": {"family":"persia","motif":"6:1> 3:1 4:0.5 7:0.5 6:1 | 4:1 3:1 6:2 |","lead":"brass1","answer":"pluck","tempo":1.02,"tr":-1,"temper":"martial","attempt":0},
  "于氏": {"family":"han3","motif":"3:2~ 6,:1^ 1:1 | 2:0.5 3:0.5 2:1 1:2 |","lead":"pluck4","answer":"flute","tempo":0.947,"tr":-2,"temper":"scholar","attempt":5},
  "明临於漱": {"family":"han3","motif":"2:1 6:1 1':1 6:1 | 3:1 2:1 1:1 1:1 |","lead":"flute","answer":"pluck","tempo":1.006,"tr":1,"temper":"statesman","attempt":3},
  "密友": {"family":"han3","motif":"1:0.75> 2:0.25 6:1 2':2 | 1':1.5 2':0.5 1':2 |","lead":"bow","answer":"pluck","tempo":1.058,"tr":1,"temper":"martial","attempt":0},
  "纽由": {"family":"han3","motif":"1':1> 5:0.5 6:0.5 1':1 2':1 | 1':1 5:3 |","lead":"reed","answer":"pluck","tempo":1.027,"tr":1,"temper":"martial","attempt":0},
  "刘屋句": {"family":"han3","motif":"5,:1.5> 6,:0.5 3:1 5:1 | 6:1 1':1 5:2 |","lead":"reed","answer":"pluck","tempo":1.053,"tr":-1,"temper":"martial","attempt":0},
  "驳位居": {"family":"han3","motif":"1':0.75> 2':0.25 6:1 5:2 | 6:0.5 1':0.5 3:1 5:2 |","lead":"bow","answer":"pluck","tempo":1.032,"tr":1,"temper":"martial","attempt":2},
  "位居": {"family":"han3","motif":"1':1 6:1 3:1 2:1 | 1:1 6,:1 5,:1 5:1 |","lead":"flute","answer":"pluck","tempo":1.01,"tr":-2,"temper":"statesman","attempt":0},
  "沾解": {"family":"han3","motif":"1:1 5:1 6:1 1':1 | 3':1 3':1 1':2 |","lead":"flute","answer":"pluck","tempo":0.995,"tr":2,"temper":"statesman","attempt":0},
  "味邹": {"family":"han3","motif":"3:1.5 6,:0.5 3:1 5:1 | 2':2 1':2 |","lead":"bow","answer":"pluck","tempo":1.016,"tr":-1,"temper":"statesman","attempt":0},
  "忠萱": {"family":"han3","motif":"1':1.5> 3':0.5 2':1 3':1 | 1':1 5:3 |","lead":"brass1","answer":"pluck","tempo":1.037,"tr":0,"temper":"martial","attempt":0},
  "连珍": {"family":"han3","motif":"6,:1> 5,:0.5 6,:0.5 1:1 5,:1 | 2:1.5 3:0.5 6,:2 |","lead":"bow","answer":"pluck","tempo":1.038,"tr":-1,"temper":"martial","attempt":0},
  "真忠": {"family":"han3","motif":"6,:1> 1:0.5 3:0.5 1':1 2':1 | 2':0.5 1':0.5 6:1 6:2 |","lead":"bow","answer":"pluck","tempo":1.048,"tr":-2,"temper":"martial","attempt":0},
  "真勿": {"family":"han3","motif":"5:1> 6:0.5 1':0.5 3:1 1':1 | 3':1.5 1':0.5 5:2 |","lead":"brass1","answer":"pluck","tempo":1.04,"tr":-2,"temper":"martial","attempt":0},
  "麻品": {"family":"han3","motif":"6:1 1':1 6:2 | 1':1 6:1 5:2 |","lead":"bow","answer":"pluck","tempo":1,"tr":-1,"temper":"statesman","attempt":2},
  "神功皇后": {"family":"wa","motif":"4:1.5> 6:0.5 7:1 3:1 | 4:1 3:1 1':2 |","lead":"reed","answer":"pluck","tempo":1.046,"tr":2,"temper":"martial","attempt":0},
  "仲哀天皇": {"family":"wa","motif":"4,:0.75> 6,:0.25 7,:1 1:2 | 7,:1 4:3 |","lead":"bow","answer":"pluck","tempo":1.044,"tr":2,"temper":"martial","attempt":0},
  "武内宿祢": {"family":"wa","motif":"6:1 4:0.5 6:0.5 7:2~ | 6:0.5 7:0.5 6:1 6:2 |","lead":"flute","answer":"pluck","tempo":0.953,"tr":0,"temper":"scholar","attempt":0},
  "忍熊王": {"family":"wa","motif":"4:1> 1':1 3':0.5 7:0.5 4:1 | 3:1 1:1 4:2 |","lead":"bow","answer":"pluck","tempo":1.035,"tr":-2,"temper":"martial","attempt":0},
  "田油津媛": {"family":"wa","motif":"4:1> 1:1 7,:0.5 1:0.5 3:1 | 7,:0.5 4,:0.5 4,:1 4:2 |","lead":"bow","answer":"pluck","tempo":1.057,"tr":-1,"temper":"martial","attempt":0},
  "琐奴": {"family":"steppe","motif":"1':1> 6:0.5 2:0.5 1:1 3:1 | 6:1.5 3':0.5 5:2 |","lead":"brass1","answer":"pluck","tempo":1.022,"tr":1,"temper":"martial","attempt":0},
  "郁筑鞬": {"family":"steppe","motif":"5:0.75> 3:0.25 2:1 5:2 | 3:1 5:3 |","lead":"reed","answer":"pluck","tempo":1.029,"tr":-1,"temper":"martial","attempt":0},
  "蒲头": {"family":"steppe","motif":"5,:1> 2:0.5 1:0.5 6,:1 5,:1 | 5,:1 5,:1 5:2 |","lead":"brass1","answer":"pluck","tempo":1.036,"tr":-2,"temper":"martial","attempt":0},
  "修武卢": {"family":"steppe","motif":"1:1.5> 2:0.5 3:1 5:1 | 3:1 2:1 1:2 |","lead":"bow","answer":"pluck","tempo":1.047,"tr":0,"temper":"martial","attempt":0},
  "骨进": {"family":"steppe","motif":"5,:1> 5,:0.5 5,:0.5 5,:1 1:1 | 6,:1 5:3 |","lead":"brass1","answer":"pluck","tempo":1.052,"tr":0,"temper":"martial","attempt":0},
  "护留": {"family":"steppe","motif":"1:1> 5:0.5 2':0.5 3':1 2':1 | 1':1 1':3 |","lead":"reed","answer":"pluck","tempo":1.025,"tr":-2,"temper":"martial","attempt":0},
  "阿罗槃": {"family":"steppe","motif":"6:1> 5:0.5 1':0.5 6:1 1':1 | 6:1.5 2:0.5 6:2 |","lead":"reed","answer":"pluck","tempo":1.059,"tr":2,"temper":"martial","attempt":0},
  "诘汾": {"family":"steppe","motif":"6:0.5> 5:0.5 3:1 1':1.5 3':0.5 | 2':1 6:3 |","lead":"bow","answer":"pluck","tempo":1.028,"tr":-1,"temper":"martial","attempt":0},
  "窦宾": {"family":"steppe","motif":"6,:0.5> 6,:0.5 1:1 6,:1.5 6,:0.5 | 1:1.5 6,:0.5 6:2 |","lead":"brass1","answer":"pluck","tempo":1.059,"tr":-2,"temper":"martial","attempt":1},
  "蔡琰": {"family":"hua","motif":"1':1 5:1^ 6:1 5:0.5 3:0.5 | 2:0.5 3:0.5 2:1 6:2~ |","lead":"flute2","answer":"pluck","tempo":0.951,"tr":1,"temper":"scholar","attempt":8},
  "仓慈": {"family":"hua","motif":"5:1 6:1 1':1 3':1 | 5:2 5:2 |","lead":"flute","answer":"pluck","tempo":1.009,"tr":2,"temper":"statesman","attempt":1},
  "张就": {"family":"hua","motif":"3:1 5:1 2':2 | 1':2 1':2 |","lead":"pluck","answer":"flute","tempo":0.998,"tr":1,"temper":"statesman","attempt":4},
  "钱博": {"family":"hua","motif":"3:1> 2:1 5:0.5 1:0.5 6,:1 | 1:0.5 3:0.5 2:1 1:2 |","lead":"brass1","answer":"pluck","tempo":1.03,"tr":-1,"temper":"martial","attempt":0},
  "戴良": {"family":"hua","motif":"2:1 6:1 5:1 3:1 | 6,:1 1:3 |","lead":"flute","answer":"pluck","tempo":0.989,"tr":1,"temper":"statesman","attempt":0},
  "陈时": {"family":"hua","motif":"6:2 5:1 6:1 | 1':2 6:2 |","lead":"flute","answer":"pluck","tempo":0.998,"tr":-2,"temper":"statesman","attempt":0},
  "陆凯": {"family":"hua","motif":"6:1 1':1 5:2 | 2':1 3':1 5:2 |","lead":"pluck","answer":"flute","tempo":1,"tr":-2,"temper":"statesman","attempt":0},
  "帕皮里乌斯": {"family":"roman","motif":"7:1 5:1 6:2 | 1':1 2':1 6:2 |","lead":"bow","answer":"pluck","tempo":1.015,"tr":0,"temper":"statesman","attempt":0},
  "法尔科": {"family":"roman","motif":"6:1.5 5:0.5 6:1 3:1 | 2:1 1:1 7,:1 6:1 |","lead":"pluck","answer":"flute","tempo":0.995,"tr":2,"temper":"statesman","attempt":0},
  "卡斯蒂努斯": {"family":"roman","motif":"2:1.5> 6,:0.5 7,:1 1:1 | 7,:0.5 1:0.5 4:1 2:2 |","lead":"brass1","answer":"pluck","tempo":1.036,"tr":2,"temper":"martial","attempt":0},
  "马塞卢斯": {"family":"roman","motif":"1':0.75> 3':0.25 1':1 5:2 | 4:0.5 3:0.5 1:1 6:2 |","lead":"brass1","answer":"pluck","tempo":1.032,"tr":-2,"temper":"martial","attempt":0},
  "萨图尼努斯": {"family":"roman","motif":"1':2 6:1 7:1 | 1':1 2':1 1':1 6:1 |","lead":"bow","answer":"pluck","tempo":1.002,"tr":0,"temper":"statesman","attempt":0},
  "克劳迪安": {"family":"roman","motif":"2:1> 5:0.5 6:0.5 7:1 6:1 | 3:1 2:3 |","lead":"brass1","answer":"pluck","tempo":1.043,"tr":2,"temper":"martial","attempt":0},
  "安提帕特": {"family":"roman","motif":"2:1 1:0.5 2:0.5 3:2~ | 4:0.5 7:0.5 1':1 1':2 |","lead":"pluck4","answer":"flute","tempo":0.941,"tr":-1,"temper":"scholar","attempt":1},
  "斐洛斯特拉": {"family":"roman","motif":"7:1 6:1 7:1 6:0.5 2':0.5 | 3':2~ 6:2 |","lead":"flute","answer":"pluck","tempo":0.962,"tr":2,"temper":"scholar","attempt":0},
  "赫罗狄安": {"family":"roman","motif":"2:1 3:1 4:1 5:0.5 4:0.5 | 3:1 1:3~ |","lead":"pluck4","answer":"flute","tempo":0.966,"tr":0,"temper":"scholar","attempt":3},
  "克莱门斯": {"family":"roman","motif":"2:1 4:1 3:1 6:0.5 5:0.5 | 7:1 2':3~ |","lead":"flute2","answer":"pluck","tempo":0.948,"tr":-1,"temper":"scholar","attempt":0},
  "普罗提诺": {"family":"roman","motif":"3:2~ 2:1 3:1 | 4:0.5 3:0.5 2:1 1:2 |","lead":"flute2","answer":"pluck","tempo":0.94,"tr":-1,"temper":"scholar","attempt":3},
  "梅基乌斯": {"family":"roman","motif":"6:2 2':1 4:1 | 2:1 3:1 4:1 6:1 |","lead":"pluck","answer":"flute","tempo":1.007,"tr":1,"temper":"statesman","attempt":1},
  "阿摩尼阿斯": {"family":"roman","motif":"5:1.5 6:0.5 7:1 1':1 | 6:1 5:3~ |","lead":"flute2","answer":"pluck","tempo":0.963,"tr":2,"temper":"scholar","attempt":0},
  "小戈尔迪安": {"family":"roman","motif":"7:1 1':0.5 7:0.5 4:2~ | 5:2 5:2 |","lead":"flute2","answer":"pluck","tempo":0.962,"tr":-1,"temper":"scholar","attempt":0},
  "西普里安": {"family":"roman","motif":"6:1 1':0.5 4:0.5 5:2~ | 6:0.5 5:0.5 4:1 6:2 |","lead":"flute2","answer":"pluck","tempo":0.944,"tr":2,"temper":"scholar","attempt":2},
  "普劳蒂拉": {"family":"roman","motif":"7:1.5 1':0.5^ 7:1 4:1 | 3:1 5:3 |","lead":"pluck","answer":"flute","tempo":0.983,"tr":-1,"temper":"statesman","attempt":0},
  "科尔尼菲恰": {"family":"roman","motif":"2:1 3:1^ 4:1 3:0.5 2:0.5 | 1:0.5 2:0.5 1:1 1:2~ |","lead":"flute2","answer":"pluck","tempo":0.975,"tr":0,"temper":"scholar","attempt":0},
  "埃利安": {"family":"roman","motif":"3:1 2:0.5 3:0.5 6:2 | 7:1 1':3~ |","lead":"flute2","answer":"pluck","tempo":0.973,"tr":-1,"temper":"scholar","attempt":1},
  "希波吕托斯": {"family":"roman","motif":"6:1.5 7:0.5 1':1 2':1 | 3':1 2':1 5:2~ |","lead":"flute","answer":"pluck","tempo":0.962,"tr":-2,"temper":"scholar","attempt":0},
  "阿非利加努": {"family":"roman","motif":"7:1 3':0.5 2':0.5 3':2~ | 4:0.5 3:0.5 4:1 6:2 |","lead":"flute2","answer":"pluck","tempo":0.959,"tr":2,"temper":"scholar","attempt":1},
  "克劳狄乌斯": {"family":"roman","motif":"7:0.5> 1':0.5 2':1 3':1.5 6:0.5 | 2':1 3':1 5:2 |","lead":"bow","answer":"pluck","tempo":1.053,"tr":-1,"temper":"martial","attempt":1},
  "奥庇安": {"family":"roman","motif":"1':1 3':1 2':1 3':0.5 4:0.5 | 5:0.5 6:0.5 4:1 6:2~ |","lead":"flute","answer":"pluck","tempo":0.972,"tr":-2,"temper":"scholar","attempt":1},
  "塔西佗": {"family":"roman","motif":"2:1.5 6,:0.5 4,:1 1:1 | 3:1 2:1 7,:1 1:1 |","lead":"bow","answer":"pluck","tempo":1.001,"tr":0,"temper":"statesman","attempt":1},
  "萨比努斯": {"family":"roman","motif":"5:0.75> 7:0.25 1':1 7:2 | 2':0.5 6:0.5 3:1 5:2 |","lead":"reed","answer":"pluck","tempo":1.046,"tr":1,"temper":"martial","attempt":1},
  "梅诺菲卢斯": {"family":"roman","motif":"6,:1> 6,:0.5 2:0.5 3:1 6:1 | 2':1 3':1 6:2 |","lead":"brass1","answer":"pluck","tempo":1.027,"tr":2,"temper":"martial","attempt":0},
  "克里斯皮努": {"family":"roman","motif":"6:0.75> 4:0.25 2:1 5:2 | 4:1.5 2:0.5 6:2 |","lead":"brass1","answer":"pluck","tempo":1.021,"tr":-2,"temper":"martial","attempt":0},
  "卡佩利安": {"family":"roman","motif":"5:0.5> 3:0.5 4:1 6:1.5 7:0.5 | 1':0.5 2':0.5 7:1 5:2 |","lead":"brass1","answer":"pluck","tempo":1.043,"tr":-1,"temper":"martial","attempt":0},
  "凯列阿利斯": {"family":"roman","motif":"1':1 4:1 5:1 6:1 | 7:1 6:3 |","lead":"pluck","answer":"flute","tempo":0.996,"tr":-1,"temper":"statesman","attempt":0},
  "甘尼斯": {"family":"roman","motif":"2:1 1:1 7,:1 4,:0.5 5,:0.5 | 4,:0.5 1:0.5 2:1 1:2~ |","lead":"flute2","answer":"pluck","tempo":0.963,"tr":2,"temper":"scholar","attempt":1},
  "安提奥库": {"family":"roman","motif":"6:1.5 7:0.5 2':1 6:1 | 7:1 5:3~ |","lead":"flute2","answer":"pluck","tempo":0.949,"tr":0,"temper":"scholar","attempt":0},
  "根提安": {"family":"roman","motif":"4:1 5:1 6:1 1':1 | 7:1 2':3 |","lead":"pluck","answer":"flute","tempo":0.984,"tr":-2,"temper":"statesman","attempt":1},
  "瓦勒里安": {"family":"roman","motif":"2:1.5> 7,:0.5 3:1 6:1 | 7:1 2':3 |","lead":"reed","answer":"pluck","tempo":1.055,"tr":1,"temper":"martial","attempt":1},
  "特里基安": {"family":"roman","motif":"4:1.5> 5:0.5 7:1 1':1 | 2':0.5 7:0.5 6:1 2:2 |","lead":"bow","answer":"pluck","tempo":1.039,"tr":-1,"temper":"martial","attempt":0},
  "佩尔佩图斯": {"family":"roman","motif":"6:1 7:1 1':2 | 2':1 1':1 7:1 6:1 |","lead":"pluck","answer":"flute","tempo":0.99,"tr":-2,"temper":"statesman","attempt":2},
  "苏巴提安": {"family":"roman","motif":"3:1 6:1 7:2 | 1':2 2':2 |","lead":"pluck","answer":"flute","tempo":0.987,"tr":-2,"temper":"statesman","attempt":4},
  "米努基乌斯": {"family":"roman","motif":"5:1 6:0.5 7:0.5 1':2 | 2':1 5:3~ |","lead":"flute","answer":"pluck","tempo":0.976,"tr":-1,"temper":"scholar","attempt":0},
  "阿特纳奥斯": {"family":"roman","motif":"1':1 2':0.5 1':0.5 3':2~ | 2':2 6:2 |","lead":"flute2","answer":"pluck","tempo":0.967,"tr":-2,"temper":"scholar","attempt":3},
  "亚历山德": {"family":"roman","motif":"7:2~ 6:1 5:1 | 4:0.5 7:0.5 6:1 6:2 |","lead":"pluck4","answer":"flute","tempo":0.969,"tr":0,"temper":"scholar","attempt":0},
  "帕卡提安": {"family":"roman","motif":"2:1> 1:1 2:0.5 1:0.5 5,:1 | 6,:1.5 5,:0.5 2:2 |","lead":"brass1","answer":"pluck","tempo":1.042,"tr":1,"temper":"martial","attempt":0},
  "瓦利乌斯": {"family":"roman","motif":"6:1> 4:1 1:0.5 2:0.5 1:1 | 2:1 6:3 |","lead":"brass1","answer":"pluck","tempo":1.034,"tr":0,"temper":"martial","attempt":1},
  "曼特尼乌斯": {"family":"roman","motif":"3:1 4:1 5:2 | 6:2 2':2 |","lead":"pluck","answer":"flute","tempo":0.992,"tr":0,"temper":"statesman","attempt":2},
  "普里米安": {"family":"roman","motif":"4:2 6:1 7:1 | 6:1 5:1 2:2 |","lead":"pluck","answer":"flute","tempo":1.001,"tr":-2,"temper":"statesman","attempt":1},
  "保利努斯": {"family":"roman","motif":"6:1.5 7:0.5 6:1 5:1 | 1':1 7:1 6:2 |","lead":"flute","answer":"pluck","tempo":0.989,"tr":0,"temper":"statesman","attempt":2},
  "巴尔巴鲁斯": {"family":"roman","motif":"1':2 2':1 7:1 | 6:1 5:1 6:1 6:1 |","lead":"flute","answer":"pluck","tempo":1.002,"tr":1,"temper":"statesman","attempt":2},
  "特尔图卢斯": {"family":"roman","motif":"1':1 2':1 5:2 | 1':1 6:3 |","lead":"bow","answer":"pluck","tempo":1.01,"tr":2,"temper":"statesman","attempt":1},
  "图利乌斯": {"family":"roman","motif":"6,:1.5> 1:0.5 7,:1 3:1 | 4:1 5:1 6:2 |","lead":"reed","answer":"pluck","tempo":1.025,"tr":-2,"temper":"martial","attempt":0},
  "希罗尼米安": {"family":"roman","motif":"7:2~ 1':1 2':1 | 1':0.5 4:0.5 5:1 6:2 |","lead":"flute","answer":"pluck","tempo":0.973,"tr":1,"temper":"scholar","attempt":1},
  "德克斯特": {"family":"roman","motif":"6:1 7:1 1':2 | 6:1 2':1 1':1 6:1 |","lead":"bow","answer":"pluck","tempo":1.013,"tr":2,"temper":"statesman","attempt":1},
  "胡纳": {"family":"arabia","motif":"3:1 1:1 4:2 | 5:2 1:2 |","lead":"flute","answer":"pluck","tempo":1.015,"tr":2,"temper":"statesman","attempt":0},
  "阿纳克": {"family":"persia","motif":"1:1> 7,:1 1:0.5 5,:0.5 7,:1 | 4,:1.5 3:0.5 1:2 |","lead":"reed","answer":"pluck","tempo":1.058,"tr":2,"temper":"martial","attempt":1},
  "迪娜格": {"family":"persia","motif":"7:1 6:1^ 7:1 4:1 | 5:2 5:2 |","lead":"bow","answer":"pluck","tempo":0.995,"tr":2,"temper":"statesman","attempt":1},
  "塞菲利亚": {"family":"persia","motif":"3:1 4:1^ 3:2 | 2:1 1:3 |","lead":"pluck","answer":"flute","tempo":1.005,"tr":-2,"temper":"statesman","attempt":2},
  "米赫尔达特": {"family":"persia","motif":"1:0.5> 2:0.5 3:1 4:1.5 6:0.5 | 2':1 6:1 1':2 |","lead":"bow","answer":"pluck","tempo":1.048,"tr":2,"temper":"martial","attempt":0},
  "尼罗法尔": {"family":"persia","motif":"7:1.5> 1':0.5 2':1 7:1 | 2':1 6:1 5:2 |","lead":"brass1","answer":"pluck","tempo":1.042,"tr":0,"temper":"martial","attempt":0},
  "拉克巴克特": {"family":"persia","motif":"6:1> 2':1 3':0.5 5:0.5 2:1 | 1:1 7,:1 6:2 |","lead":"reed","answer":"pluck","tempo":1.051,"tr":2,"temper":"martial","attempt":0},
  "毗摩阿周那": {"family":"persia","motif":"6:1.5> 2':0.5 5:1 1':1 | 2':1.5 7:0.5 6:2 |","lead":"reed","answer":"pluck","tempo":1.059,"tr":-2,"temper":"martial","attempt":0},
  "阿塔瓦斯德": {"family":"persia","motif":"6:1.5> 1':0.5 2':1 4:1 | 7:1 6:3 |","lead":"reed","answer":"pluck","tempo":1.03,"tr":0,"temper":"martial","attempt":0},
  "帕提格": {"family":"persia","motif":"7:1.5 6:0.5 2':1 3':1 | 4:1 6:3~ |","lead":"pluck4","answer":"flute","tempo":0.978,"tr":1,"temper":"scholar","attempt":0},
  "撒母耳": {"family":"arabia","motif":"2:1.5 7,:0.5 1:1 2:1 | 5:1 6:1 1':2~ |","lead":"flute","answer":"pluck","tempo":0.971,"tr":2,"temper":"scholar","attempt":0},
  "拉夫": {"family":"arabia","motif":"1:1 7,:1 6,:1 5,:0.5 6,:0.5 | 7,:2~ 1:2 |","lead":"pluck4","answer":"flute","tempo":0.942,"tr":-2,"temper":"scholar","attempt":2},
  "哈夫特瓦德": {"family":"persia","motif":"5:1> 1':1 2':0.5 1':0.5 6:1 | 4:1 5:1 5:2 |","lead":"brass1","answer":"pluck","tempo":1.031,"tr":-2,"temper":"martial","attempt":0},
  "沙胡伊": {"family":"persia","motif":"1:1> 4:1 5:0.5 6:0.5 7:1 | 6:0.5 3:0.5 4:1 1':2 |","lead":"reed","answer":"pluck","tempo":1.03,"tr":0,"temper":"martial","attempt":0},
  "古尔纳尔": {"family":"persia","motif":"1:1 2:1^ 3:1 4:0.5 5:0.5 | 7:0.5 6:0.5 5:1 1:2~ |","lead":"flute","answer":"pluck","tempo":0.962,"tr":1,"temper":"scholar","attempt":0},
  "古什纳斯普": {"family":"persia","motif":"3:1.5> 2:0.5 6,:1 1:1 | 2:1 1:1 1:2 |","lead":"bow","answer":"pluck","tempo":1.044,"tr":2,"temper":"martial","attempt":0},
  "安玄": {"family":"persia","motif":"6:1 7:0.5 1':0.5 7:2 | 4:1 6:3~ |","lead":"flute","answer":"pluck","tempo":0.973,"tr":0,"temper":"scholar","attempt":0},
  "弗拉阿特斯": {"family":"persia","motif":"5,:0.5> 7,:0.5 2:1 3:1.5 1:0.5 | 6,:1.5 7,:0.5 5:2 |","lead":"reed","answer":"pluck","tempo":1.038,"tr":0,"temper":"martial","attempt":1},
  "科齐亚": {"family":"persia","motif":"5,:0.5> 6,:0.5 5,:1 1:1.5 2:0.5 | 3:1 4:1 5:2 |","lead":"bow","answer":"pluck","tempo":1.021,"tr":0,"temper":"martial","attempt":0},
  "达塔瓦尔纳": {"family":"persia","motif":"1:0.5> 2:0.5 3:1 2:1.5 4:0.5 | 3:1 1:3 |","lead":"bow","answer":"pluck","tempo":1.021,"tr":2,"temper":"martial","attempt":0},
  "沙赫卢法": {"family":"persia","motif":"5:1.5 4:0.5 5:1 6:1 | 7:2~ 5:2 |","lead":"pluck4","answer":"flute","tempo":0.949,"tr":2,"temper":"scholar","attempt":0},
  "戈塔尔兹": {"family":"persia","motif":"1:1> 5,:0.5 7,:0.5 1:1 4:1 | 5:1 6:1 1':2 |","lead":"brass1","answer":"pluck","tempo":1.025,"tr":0,"temper":"martial","attempt":3},
  "米赫兰": {"family":"persia","motif":"3:0.75> 4:0.25 5:1 4:2 | 5:1 1':1 1':2 |","lead":"brass1","answer":"pluck","tempo":1.024,"tr":-2,"temper":"martial","attempt":0},
  "苏伦": {"family":"persia","motif":"3:0.75> 7,:0.25 6,:1 1:2 | 2:1 4:1 1:2 |","lead":"reed","answer":"pluck","tempo":1.057,"tr":-2,"temper":"martial","attempt":0},
  "卡伦": {"family":"persia","motif":"5,:0.5> 6,:0.5 1:1 7,:1.5 5,:0.5 | 5,:0.5 5,:0.5 5,:1 5:2 |","lead":"brass1","answer":"pluck","tempo":1.038,"tr":0,"temper":"martial","attempt":1},
  "弗拉哈特": {"family":"persia","motif":"6:0.5> 5:0.5 3:1 2:1.5 1:0.5 | 7,:1 6,:1 6:2 |","lead":"bow","answer":"pluck","tempo":1.054,"tr":-2,"temper":"martial","attempt":0},
  "扎尔梅尔": {"family":"persia","motif":"7:1> 6:1 3:0.5 4:0.5 5:1 | 4:1 3:1 5:2 |","lead":"bow","answer":"pluck","tempo":1.043,"tr":-2,"temper":"martial","attempt":0},
  "阿斯帕班": {"family":"persia","motif":"6:1.5> 7:0.5 1':1 2':1 | 6:0.5 5:0.5 6:1 6:2 |","lead":"bow","answer":"pluck","tempo":1.027,"tr":0,"temper":"martial","attempt":0},
  "阿卜弥施诃": {"family":"persia","motif":"5:1 1':0.5 2':0.5 3':2~ | 2':2 5:2 |","lead":"flute2","answer":"pluck","tempo":0.976,"tr":-1,"temper":"scholar","attempt":0},
  "巴伽瓦尔那": {"family":"persia","motif":"7:1 2':1 3':2 | 2':1 1':1 6:2 |","lead":"pluck","answer":"flute","tempo":0.99,"tr":2,"temper":"statesman","attempt":0},
  "米拉赫瓦拉": {"family":"persia","motif":"1:1.5> 4:0.5 6:1 2':1 | 1':0.5 7:0.5 2':1 1':2 |","lead":"bow","answer":"pluck","tempo":1.036,"tr":2,"temper":"martial","attempt":0},
  "安世高": {"family":"persia","motif":"1':1 7:1 1':1 7:0.5 1':0.5 | 6:1 7:1 6:2~ |","lead":"flute2","answer":"pluck","tempo":0.976,"tr":2,"temper":"scholar","attempt":3},
  "伊扎特": {"family":"persia","motif":"6,:0.5> 7,:0.5 3:1 5:1.5 2:0.5 | 1:1 6:3 |","lead":"reed","answer":"pluck","tempo":1.025,"tr":-1,"temper":"martial","attempt":0},
  "巴巴伊": {"family":"persia","motif":"6:0.75> 5:0.25 7:1 3':2 | 6:1.5 3:0.5 6:2 |","lead":"reed","answer":"pluck","tempo":1.049,"tr":0,"temper":"martial","attempt":0},
  "卡姆纳斯": {"family":"persia","motif":"1:0.75> 3:0.25 5:1 1':2 | 5:1 1:3 |","lead":"brass1","answer":"pluck","tempo":1.032,"tr":0,"temper":"martial","attempt":0},
  "卡尔塔姆": {"family":"persia","motif":"5:1> 6:0.5 4:0.5 1:1 5,:1 | 5,:0.5 5,:0.5 5,:1 5:2 |","lead":"bow","answer":"pluck","tempo":1.024,"tr":0,"temper":"martial","attempt":0},
  "班杜": {"family":"arabia","motif":"1:0.75> 3:0.25 4:1 2:2 | 6,:1 3:1 1:2 |","lead":"bow","answer":"pluck","tempo":1.049,"tr":0,"temper":"martial","attempt":0},
  "穆阿维叶": {"family":"arabia","motif":"1':1> 7:1 4:0.5 6:0.5 1':1 | 7:0.5 1':0.5 4:1 6:2 |","lead":"reed","answer":"pluck","tempo":1.023,"tr":-2,"temper":"martial","attempt":0},
  "马利克": {"family":"arabia","motif":"7:1.5> 3':0.5 5:1 1':1 | 2':1 5:3 |","lead":"brass1","answer":"pluck","tempo":1.049,"tr":2,"temper":"martial","attempt":0},
  "达马尔阿莱": {"family":"arabia","motif":"1':1> 7:0.5 2':0.5 3':1 5:1 | 4:1 6:3 |","lead":"bow","answer":"pluck","tempo":1.054,"tr":-2,"temper":"martial","attempt":0},
  "拉卜沙姆斯": {"family":"arabia","motif":"6,:1> 6,:1 7,:0.5 1:0.5 2:1 | 1:1.5 7,:0.5 6:2 |","lead":"reed","answer":"pluck","tempo":1.033,"tr":0,"temper":"martial","attempt":0},
  "马努": {"family":"arabia","motif":"5:1> 1':0.5 7:0.5 1':1 3':1 | 7:1.5 6:0.5 5:2 |","lead":"brass1","answer":"pluck","tempo":1.054,"tr":1,"temper":"martial","attempt":0},
  "沙尔贝勒": {"family":"arabia","motif":"1:1.5> 7,:0.5 3:1 2:1 | 7,:1 6,:1 1:2 |","lead":"reed","answer":"pluck","tempo":1.056,"tr":-1,"temper":"martial","attempt":0},
  "贾德希玛": {"family":"arabia","motif":"7:1> 1':0.5 2':0.5 1':1 6:1 | 5:0.5 2:0.5 3:1 5:2 |","lead":"bow","answer":"pluck","tempo":1.032,"tr":2,"temper":"martial","attempt":0},
  "阿姆鲁": {"family":"arabia","motif":"6:0.75> 1':0.25 7:1 1':2 | 2':1.5 3':0.5 6:2 |","lead":"bow","answer":"pluck","tempo":1.042,"tr":0,"temper":"martial","attempt":0},
  "阿比内尔加": {"family":"arabia","motif":"3:1.5> 6:0.5 7:1 4:1 | 6:1.5 1':0.5 1':2 |","lead":"brass1","answer":"pluck","tempo":1.055,"tr":1,"temper":"martial","attempt":0},
  "亚里姆": {"family":"arabia","motif":"6:1> 5:0.5 2:0.5 3:1 4:1 | 5:0.5 4:0.5 5:1 6:2 |","lead":"reed","answer":"pluck","tempo":1.054,"tr":2,"temper":"martial","attempt":0},
  "纳沙卡里布": {"family":"arabia","motif":"1:1> 5,:0.5 6,:0.5 4,:1 2:1 | 3:0.5 5:0.5 6:1 1':2 |","lead":"brass1","answer":"pluck","tempo":1.029,"tr":1,"temper":"martial","attempt":0},
  "萨迈": {"family":"arabia","motif":"1:1 6,:1^ 5,:2 | 7,:1 1:3 |","lead":"flute","answer":"pluck","tempo":0.999,"tr":-1,"temper":"statesman","attempt":1},
  "亚希尔": {"family":"arabia","motif":"3:0.5> 2:0.5 4:1 5:1.5 7:0.5 | 4:1 1:3 |","lead":"reed","answer":"pluck","tempo":1.033,"tr":0,"temper":"martial","attempt":0},
  "奥斯拉特": {"family":"arabia","motif":"7:0.5> 5:0.5 6:1 7:1.5 1':0.5 | 7:1.5 3':0.5 5:2 |","lead":"brass1","answer":"pluck","tempo":1.025,"tr":-2,"temper":"martial","attempt":0},
  "普里斯库斯": {"family":"arabia","motif":"7:1 1':1 6:1 7:1 | 1':1 7:1 5:1 6:1 |","lead":"bow","answer":"pluck","tempo":0.996,"tr":-2,"temper":"statesman","attempt":2},
  "马里努斯": {"family":"arabia","motif":"7:1.5 1':0.5 3':1 4:1 | 1:1 7,:1 6,:1 6:1 |","lead":"pluck","answer":"flute","tempo":1.013,"tr":-2,"temper":"statesman","attempt":1},
  "哈伊兰": {"family":"arabia","motif":"1':1.5> 2':0.5 5:1 1':1 | 7:1 6:3 |","lead":"brass1","answer":"pluck","tempo":1.028,"tr":-2,"temper":"martial","attempt":0},
  "瓦埃勒": {"family":"arabia","motif":"1:1> 2:0.5 4:0.5 7:1 1':1 | 2':1 1':1 1':2 |","lead":"bow","answer":"pluck","tempo":1.051,"tr":0,"temper":"martial","attempt":0},
  "阿维达": {"family":"arabia","motif":"6:1 7:0.5 3':0.5 4:2~ | 7:0.5 4:0.5 5:1 6:2 |","lead":"flute","answer":"pluck","tempo":0.978,"tr":0,"temper":"scholar","attempt":3},
  "乌克巴": {"family":"arabia","motif":"3:0.75> 6:0.25 3:1 7,:2 | 1:0.5 7,:0.5 1:1 1:2 |","lead":"bow","answer":"pluck","tempo":1.035,"tr":0,"temper":"martial","attempt":0},
  "卡里布伊勒": {"family":"arabia","motif":"1:0.75> 6,:0.25 3:1 7,:2 | 6,:1 1:3 |","lead":"bow","answer":"pluck","tempo":1.048,"tr":1,"temper":"martial","attempt":0},
  "马迪卡里布": {"family":"arabia","motif":"1:0.5> 2:0.5 5:1 6:1.5 7:0.5 | 1':0.5 6:0.5 5:1 1':2 |","lead":"bow","answer":"pluck","tempo":1.046,"tr":0,"temper":"martial","attempt":0},
  "萨德伊勒": {"family":"arabia","motif":"5:1> 6:1 7:0.5 1':0.5 7:1 | 1':1.5 2':0.5 5:2 |","lead":"brass1","answer":"pluck","tempo":1.058,"tr":1,"temper":"martial","attempt":0},
  "沙赫尔": {"family":"arabia","motif":"7:1> 1':1 3':0.5 4:0.5 1:1 | 3:1 5:1 5:2 |","lead":"brass1","answer":"pluck","tempo":1.038,"tr":0,"temper":"martial","attempt":0},
  "哈尔斯": {"family":"arabia","motif":"1:1.5> 5,:0.5 6,:1 4,:1 | 5,:1 1:3 |","lead":"brass1","answer":"pluck","tempo":1.042,"tr":2,"temper":"martial","attempt":0},
  "祖海尔": {"family":"arabia","motif":"1:0.5> 6,:0.5 2:1 3:1.5 4:0.5 | 1:1 1:3 |","lead":"brass1","answer":"pluck","tempo":1.043,"tr":-2,"temper":"martial","attempt":0},
  "纳兰吉利": {"family":"indic","motif":"1:1> 3:1 2:0.5 1:0.5 2:1 | 5:1 6:1 1':2 |","lead":"brass1","answer":"pluck","tempo":1.045,"tr":-1,"temper":"martial","attempt":1},
  "布塔潘迪扬": {"family":"indic","motif":"1:0.75> 3:0.25 2:1 7,:2 | 6,:1 1:3 |","lead":"reed","answer":"pluck","tempo":1.049,"tr":1,"temper":"martial","attempt":0},
  "佩伦戈彭杜": {"family":"indic","motif":"1:1 2:1^ 3:1 2:0.5 3:0.5 | 2:1 1:3~ |","lead":"pluck4","answer":"flute","tempo":0.968,"tr":1,"temper":"scholar","attempt":1},
  "纳尔穆迪": {"family":"indic","motif":"1:1.5> 2:0.5 1:1 #4:1 | 6:1 1:3 |","lead":"reed","answer":"pluck","tempo":1.048,"tr":2,"temper":"martial","attempt":0},
  "佩伦切拉尔": {"family":"indic","motif":"1:1> 2:0.5 3:0.5 2:1 3:1 | 6:0.5 5:0.5 #4:1 1:2 |","lead":"brass1","answer":"pluck","tempo":1.035,"tr":2,"temper":"martial","attempt":1},
  "朱拉那伽": {"family":"indic","motif":"7:1> 3':1 6:0.5 7:0.5 6:1 | 7:1 5:3 |","lead":"brass1","answer":"pluck","tempo":1.035,"tr":-2,"temper":"martial","attempt":0},
  "库达那伽": {"family":"indic","motif":"1:1> 3:1 5:0.5 6:0.5 5:1 | 2:1 1:3 |","lead":"reed","answer":"pluck","tempo":1.034,"tr":-2,"temper":"martial","attempt":0},
  "内敦吉利": {"family":"indic","motif":"6:1> 7:1 6:0.5 5:0.5 7:1 | 6:1.5 #4:0.5 6:2 |","lead":"reed","answer":"pluck","tempo":1.055,"tr":0,"temper":"martial","attempt":0},
  "森甘南": {"family":"indic","motif":"1':0.75> 3':0.25 5:1 6:2 | 3:1.5 2:0.5 6:2 |","lead":"bow","answer":"pluck","tempo":1.037,"tr":-2,"temper":"martial","attempt":1},
  "卡奈卡尔": {"family":"indic","motif":"6:1> 7:0.5 6:0.5 7:1 1':1 | #4:1 6:3 |","lead":"reed","answer":"pluck","tempo":1.059,"tr":1,"temper":"martial","attempt":0},
  "阿提亚曼": {"family":"indic","motif":"7:1> 1':1 2':0.5 3':0.5 6:1 | #4:1.5 5:0.5 5:2 |","lead":"reed","answer":"pluck","tempo":1.029,"tr":0,"temper":"martial","attempt":2},
  "阿维雅尔": {"family":"indic","motif":"1':2~ 2':1^ 3':1 | 2':0.5 3':0.5 #4:1 6:2 |","lead":"pluck4","answer":"flute","tempo":0.947,"tr":-1,"temper":"scholar","attempt":0},
  "帕里": {"family":"indic","motif":"6,:0.5> 6,:0.5 6,:1 7,:1.5 3:0.5 | 2:1 6:3 |","lead":"brass1","answer":"pluck","tempo":1.03,"tr":2,"temper":"martial","attempt":0},
  "卡皮拉尔": {"family":"indic","motif":"2:1.5 1:0.5 #4:1 5:1 | #4:0.5 2:0.5 1:1 1:2~ |","lead":"flute","answer":"pluck","tempo":0.945,"tr":0,"temper":"scholar","attempt":0},
  "帕兰纳尔": {"family":"indic","motif":"7:1 1':0.5 2':0.5 1':2~ | 7:0.5 #4:0.5 5:1 6:2 |","lead":"pluck4","answer":"flute","tempo":0.951,"tr":-1,"temper":"scholar","attempt":0},
  "奥里": {"family":"indic","motif":"1:1> 5,:1 1:0.5 2:0.5 3:1 | 1:1 7,:1 1:2 |","lead":"brass1","answer":"pluck","tempo":1.054,"tr":-1,"temper":"martial","attempt":0},
  "坎纳吉": {"family":"indic","motif":"6:1.5 7:0.5^ 6:1 7:1 | 1':1 2':1 6:2~ |","lead":"flute","answer":"pluck","tempo":0.941,"tr":-1,"temper":"scholar","attempt":0},
  "跋陀罗摩伽": {"family":"indic","motif":"5:0.5> 6:0.5 7:1 2':1.5 5:0.5 | 2:1.5 3:0.5 5:2 |","lead":"brass1","answer":"pluck","tempo":1.05,"tr":0,"temper":"martial","attempt":0},
  "湿婆摩伽": {"family":"indic","motif":"3:0.75> 1:0.25 2:1 3:2 | 6:0.5 #4:0.5 7:1 1:2 |","lead":"brass1","answer":"pluck","tempo":1.053,"tr":-1,"temper":"martial","attempt":0},
  "室利笈多": {"family":"indic","motif":"5:2 6:1 7:1 | #4:1 3:1 2:1 5:1 |","lead":"pluck","answer":"flute","tempo":1.007,"tr":2,"temper":"statesman","attempt":0},
  "筏蹉衍那": {"family":"indic","motif":"2:1 3:0.5 #4:0.5 5:2~ | 6:0.5 5:0.5 #4:1 1:2 |","lead":"flute","answer":"pluck","tempo":0.978,"tr":1,"temper":"scholar","attempt":0},
  "维拉普鲁沙": {"family":"indic","motif":"1:0.5> 2:0.5 1:1 3:1.5 5:0.5 | 2:1 1:3 |","lead":"brass1","answer":"pluck","tempo":1.037,"tr":2,"temper":"martial","attempt":1},
  "伊湿伐罗": {"family":"indic","motif":"6,:0.5> 7,:0.5 6,:1 6,:1.5 6,:0.5 | 6,:1 6:3 |","lead":"reed","answer":"pluck","tempo":1.039,"tr":-1,"temper":"martial","attempt":0},
  "僧伽菩提": {"family":"indic","motif":"5:1 2:1 1:2 | 3:1 7,:1 5:2 |","lead":"pluck","answer":"flute","tempo":0.991,"tr":-2,"temper":"statesman","attempt":0},
  "哥达巴耶": {"family":"indic","motif":"7:0.75> 2':0.25 #4:1 2:2 | 3:1 5:3 |","lead":"brass1","answer":"pluck","tempo":1.056,"tr":2,"temper":"martial","attempt":0},
  "达那菩提": {"family":"indic","motif":"3:1 #4:1 5:1 6:1 | 7:1 1':3 |","lead":"bow","answer":"pluck","tempo":1.012,"tr":2,"temper":"statesman","attempt":2},
  "佩鲁瓦卢提": {"family":"indic","motif":"5:1> 7:0.5 1':0.5 7:1 3':1 | #4:1 7:1 5:2 |","lead":"bow","answer":"pluck","tempo":1.038,"tr":-2,"temper":"martial","attempt":0},
  "伊湿伐达多": {"family":"indic","motif":"7:1> #4:1 1:0.5 3:0.5 7,:1 | 6,:1.5 1:0.5 5:2 |","lead":"bow","answer":"pluck","tempo":1.046,"tr":1,"temper":"martial","attempt":0},
  "科武尔": {"family":"indic","motif":"7:2~ 3':1 #4:1 | 5:1 6:1 6:2 |","lead":"flute","answer":"pluck","tempo":0.941,"tr":-1,"temper":"scholar","attempt":2},
  "毗摩跋摩": {"family":"indic","motif":"1':1> 5:0.5 7:0.5 1':1 #4:1 | 5:0.5 #4:0.5 6:1 6:2 |","lead":"reed","answer":"pluck","tempo":1.034,"tr":2,"temper":"martial","attempt":1},
  "维祇难": {"family":"indic","motif":"7:1.5 1':0.5 2':1 1':1 | 2':0.5 1':0.5 2':1 5:2~ |","lead":"pluck4","answer":"flute","tempo":0.973,"tr":-1,"temper":"scholar","attempt":2},
  "遮罗迦": {"family":"indic","motif":"7:1 1':1 7:1 1':0.5 2':0.5 | 3':1 7:1 5:2~ |","lead":"flute","answer":"pluck","tempo":0.95,"tr":1,"temper":"scholar","attempt":6},
  "摩吒罗": {"family":"indic","motif":"1:1 #4:1 3:1 6:0.5 5:0.5 | 7:0.5 6:0.5 5:1 1':2~ |","lead":"flute2","answer":"pluck","tempo":0.976,"tr":0,"temper":"scholar","attempt":10},
  "米罗扎多": {"family":"indic","motif":"5,:1> 5,:1 7,:0.5 6,:0.5 2:1 | 3:1.5 2:0.5 5:2 |","lead":"brass1","answer":"pluck","tempo":1.058,"tr":1,"temper":"martial","attempt":0},
  "奥拉格诺": {"family":"indic","motif":"1:1.5> 2:0.5 1:1 2:1 | 7,:0.5 1:0.5 6,:1 1:2 |","lead":"reed","answer":"pluck","tempo":1.041,"tr":-2,"temper":"martial","attempt":0},
  "诺孔佐克": {"family":"indic","motif":"5:1 #4:1 3:2 | #4:1 5:1 2:1 5:1 |","lead":"pluck","answer":"flute","tempo":0.98,"tr":1,"temper":"statesman","attempt":5},
  "世友": {"family":"indic","motif":"1':1 7:0.5 1':0.5 7:2~ | 1':0.5 6:0.5 5:1 6:2 |","lead":"flute2","answer":"pluck","tempo":0.976,"tr":1,"temper":"scholar","attempt":1},
  "胁尊者": {"family":"indic","motif":"6:1.5 7:0.5 6:1 1':1 | 7:1 2':1 5:2~ |","lead":"flute","answer":"pluck","tempo":0.941,"tr":1,"temper":"scholar","attempt":0},
  "妙音": {"family":"indic","motif":"6:1 5:0.5 1':0.5 3':2~ | 2':1 3':1 6:2 |","lead":"flute","answer":"pluck","tempo":0.973,"tr":0,"temper":"scholar","attempt":0},
  "法救": {"family":"indic","motif":"7:1 6:1 7:1 1':0.5 2':0.5 | 3':1 5:3~ |","lead":"flute","answer":"pluck","tempo":0.945,"tr":0,"temper":"scholar","attempt":1},
  "僧伽罗刹": {"family":"indic","motif":"5:1 6:1 1':1 7:0.5 1':0.5 | 7:1 5:3~ |","lead":"pluck4","answer":"flute","tempo":0.977,"tr":-2,"temper":"scholar","attempt":0},
  "支娄迦谶": {"family":"indic","motif":"7:1 6:0.5 7:0.5 6:2~ | 7:1 1':1 6:2 |","lead":"flute2","answer":"pluck","tempo":0.95,"tr":1,"temper":"scholar","attempt":0},
  "支曜": {"family":"indic","motif":"7:1 1':1 7:1 1':0.5 7:0.5 | 2':0.5 1':0.5 2':1 6:2~ |","lead":"pluck4","answer":"flute","tempo":0.965,"tr":-2,"temper":"scholar","attempt":0},
  "康巨": {"family":"indic","motif":"1:2~ 2:1 #4:1 | 3:0.5 #4:0.5 5:1 1':2 |","lead":"flute2","answer":"pluck","tempo":0.964,"tr":2,"temper":"scholar","attempt":0},
  "毗罗达曼": {"family":"indic","motif":"1:1> 7,:0.5 3:0.5 #4:1 5:1 | 6:0.5 7:0.5 6:1 1':2 |","lead":"brass1","answer":"pluck","tempo":1.06,"tr":1,"temper":"martial","attempt":0},
  "耶输达曼": {"family":"indic","motif":"6:0.75> 2':0.25 3':1 6:2 | 7:0.5 1':0.5 2':1 6:2 |","lead":"brass1","answer":"pluck","tempo":1.054,"tr":0,"temper":"martial","attempt":0},
  "法恩万达": {"family":"indic","motif":"6:1 2':1 5:1 #4:1 | 5:1 6:1 5:2 |","lead":"bow","answer":"pluck","tempo":1.014,"tr":0,"temper":"statesman","attempt":0},
  "瓦赫苏": {"family":"indic","motif":"1:1> 6,:0.5 7,:0.5 5,:1 7,:1 | 1:1 1:3 |","lead":"brass1","answer":"pluck","tempo":1.057,"tr":-2,"temper":"martial","attempt":0},
  "皮萨克": {"family":"indic","motif":"1':1> 7:1 1':0.5 #4:0.5 3:1 | 2:1 7,:1 6:2 |","lead":"brass1","answer":"pluck","tempo":1.039,"tr":-1,"temper":"martial","attempt":0},
  "康孟详": {"family":"indic","motif":"3:2~ 2:1 1:1 | 2:0.5 1:0.5 6,:1 1:2 |","lead":"flute2","answer":"pluck","tempo":0.958,"tr":2,"temper":"scholar","attempt":1},
  "卡马古利亚": {"family":"indic","motif":"6:1 3:1 #4:2 | 7:2 5:2 |","lead":"bow","answer":"pluck","tempo":1.001,"tr":-1,"temper":"statesman","attempt":1},
  "支亮": {"family":"indic","motif":"7:2~ 1':1 3':1 | 2':0.5 6:0.5 5:1 6:2 |","lead":"flute2","answer":"pluck","tempo":0.952,"tr":-1,"temper":"scholar","attempt":0},
  "支法度": {"family":"indic","motif":"3:1 #4:0.5 5:0.5 3:2 | 2:1 1:3~ |","lead":"flute2","answer":"pluck","tempo":0.971,"tr":1,"temper":"scholar","attempt":0},
  "安归伽": {"family":"oasis","motif":"2:1 #4:1 6:1 7:1 | 1':1 6:1 1':2 |","lead":"flute","answer":"pluck","tempo":0.998,"tr":-1,"temper":"statesman","attempt":0},
  "黎贝耶": {"family":"oasis","motif":"5:1.5 2:0.5 3:1 #4:1 | 2:2 5:2 |","lead":"flute","answer":"pluck","tempo":1.005,"tr":0,"temper":"statesman","attempt":0},
  "毗舍那": {"family":"oasis","motif":"5:1.5> #4:0.5 7:1 1':1 | 2':1 5:3 |","lead":"reed","answer":"pluck","tempo":1.024,"tr":2,"temper":"martial","attempt":0},
  "布里耶沙": {"family":"oasis","motif":"6:1 3:1 #4:1 5:1 | 3:1 5:3 |","lead":"pluck","answer":"flute","tempo":0.999,"tr":1,"temper":"statesman","attempt":1},
  "萨迦罗": {"family":"oasis","motif":"#4:0.75> 3:0.25 #4:1 2:2 | #4:1.5 3:0.5 2':2 |","lead":"brass1","answer":"pluck","tempo":1.025,"tr":-1,"temper":"martial","attempt":0},
  "毗利耶": {"family":"oasis","motif":"#4:1.5 3:0.5 #4:1 3:1 | 5:1 #4:1 2:2~ |","lead":"flute2","answer":"pluck","tempo":0.952,"tr":1,"temper":"scholar","attempt":0},
  "多罗伽": {"family":"oasis","motif":"7:0.5> 1':0.5 2':1 5:1.5 1':0.5 | 3':1 5:3 |","lead":"reed","answer":"pluck","tempo":1.047,"tr":0,"temper":"martial","attempt":0},
  "鸠尸": {"family":"oasis","motif":"7:1> 3':1 #4:0.5 3:0.5 2:1 | 1:0.5 7,:0.5 1:1 5:2 |","lead":"brass1","answer":"pluck","tempo":1.029,"tr":-1,"temper":"martial","attempt":0},
  "索阇伽": {"family":"oasis","motif":"7:1 6:1 7:2 | 3':1 #4:1 3:1 6:1 |","lead":"pluck","answer":"flute","tempo":1.009,"tr":1,"temper":"statesman","attempt":0},
  "摩希利": {"family":"oasis","motif":"5:1 #4:1 5:1 7:1 | 6:1 5:1 2:1 5:1 |","lead":"pluck","answer":"flute","tempo":1.017,"tr":-2,"temper":"statesman","attempt":0},
  "尉迟僧诃": {"family":"oasis","motif":"7:1> #4:0.5 5:0.5 6:1 7:1 | 1':1.5 6:0.5 5:2 |","lead":"bow","answer":"pluck","tempo":1.039,"tr":-2,"temper":"martial","attempt":1},
  "古尔伽达摩": {"family":"oasis","motif":"5,:1> 7,:0.5 1:0.5 7,:1 3:1 | 7,:1.5 6,:0.5 5:2 |","lead":"bow","answer":"pluck","tempo":1.031,"tr":-1,"temper":"martial","attempt":0},
  "卑君": {"family":"oasis","motif":"3:1> 2:1 7,:0.5 3:0.5 #4:1 | 5:1 1':3 |","lead":"reed","answer":"pluck","tempo":1.031,"tr":-1,"temper":"martial","attempt":0},
  "帛延": {"family":"oasis","motif":"6:2~ 7:1 1':1 | 7:1 5:1 5:2 |","lead":"flute2","answer":"pluck","tempo":0.941,"tr":0,"temper":"scholar","attempt":1},
  "白提婆": {"family":"oasis","motif":"6,:0.75> 7,:0.25 6,:1 1:2 | 2:1.5 1:0.5 6:2 |","lead":"reed","answer":"pluck","tempo":1.044,"tr":-1,"temper":"martial","attempt":0},
  "龙尸毗": {"family":"oasis","motif":"1:1> 2:0.5 6,:0.5 5,:1 #4,:1 | 5,:0.5 #4,:0.5 6,:1 1:2 |","lead":"reed","answer":"pluck","tempo":1.033,"tr":2,"temper":"martial","attempt":0},
  "龙阿罗": {"family":"oasis","motif":"7:1.5 1':0.5 2':1 #4:1 | 5:2~ 5:2 |","lead":"flute","answer":"pluck","tempo":0.965,"tr":-1,"temper":"scholar","attempt":2},
  "苏吉陀": {"family":"oasis","motif":"5,:0.75> 6,:0.25 7,:1 1:2 | #4:1 7:1 5:2 |","lead":"brass1","answer":"pluck","tempo":1.051,"tr":1,"temper":"martial","attempt":0},
  "科利沙": {"family":"oasis","motif":"6:1> 7:0.5 1':0.5 7:1 2':1 | #4:0.5 1:0.5 #4:1 6:2 |","lead":"reed","answer":"pluck","tempo":1.037,"tr":-1,"temper":"martial","attempt":0},
  "阿伽罗": {"family":"oasis","motif":"6,:0.75> 6,:0.25 6,:1 7,:2 | 6,:0.5 6,:0.5 7,:1 6:2 |","lead":"brass1","answer":"pluck","tempo":1.027,"tr":-1,"temper":"martial","attempt":0},
  "阿须摩": {"family":"oasis","motif":"1:1.5> 7,:0.5 #4,:1 6,:1 | 5,:1 1:3 |","lead":"bow","answer":"pluck","tempo":1.024,"tr":-1,"temper":"martial","attempt":0},
  "达摩迦": {"family":"oasis","motif":"6:1 7:1 1':1 7:0.5 #4:0.5 | 3:1 5:3~ |","lead":"flute","answer":"pluck","tempo":0.943,"tr":-2,"temper":"scholar","attempt":0},
  "库维那": {"family":"oasis","motif":"1':1 7:1 3':2 | #4:2 6:2 |","lead":"pluck","answer":"flute","tempo":1.009,"tr":1,"temper":"statesman","attempt":0},
  "塔马斯帕": {"family":"oasis","motif":"5:0.75> 2:0.25 3:1 5:2 | #4:1 5:3 |","lead":"brass1","answer":"pluck","tempo":1.036,"tr":0,"temper":"martial","attempt":1},
  "苏达罗": {"family":"oasis","motif":"7:0.5> 6:0.5 2':1 3':1.5 1':0.5 | 7:1 5:3 |","lead":"bow","answer":"pluck","tempo":1.058,"tr":-2,"temper":"martial","attempt":0},
  "尸罗": {"family":"oasis","motif":"1':1> 3':1 #4:0.5 3:0.5 5:1 | 2:1 6:3 |","lead":"brass1","answer":"pluck","tempo":1.053,"tr":-1,"temper":"martial","attempt":0},
  "伐罗": {"family":"oasis","motif":"2:1> 6,:1 7,:0.5 1:0.5 5,:1 | 2:0.5 #4:0.5 1:1 2:2 |","lead":"bow","answer":"pluck","tempo":1.033,"tr":1,"temper":"martial","attempt":0},
  "毗摩犀那": {"family":"oasis","motif":"3:1 #4:1 1:1 3:1 | 7,:2 1:2 |","lead":"flute","answer":"pluck","tempo":0.997,"tr":0,"temper":"statesman","attempt":0},
  "克拉纳耶": {"family":"oasis","motif":"5:1.5 3:0.5 #4:1 1:1 | 6,:1 7,:1 6,:1 5:1 |","lead":"pluck","answer":"flute","tempo":0.994,"tr":-1,"temper":"statesman","attempt":0},
  "范熊": {"family":"nanhai","motif":"5,:0.5> 2:0.5 1:1 3:1.5 6:0.5 | 1':1 5:3 |","lead":"reed","answer":"pluck","tempo":1.035,"tr":-1,"temper":"martial","attempt":0},
  "区达": {"family":"nanhai","motif":"5:1.5> 1':0.5 2':1 5:1 | 3:0.5 2:0.5 5,:1 5:2 |","lead":"brass1","answer":"pluck","tempo":1.036,"tr":-1,"temper":"martial","attempt":0},
  "区宿": {"family":"nanhai","motif":"3:0.5> 5:0.5 2':1 3':1.5 6:0.5 | 1':1.5 3':0.5 1':2 |","lead":"bow","answer":"pluck","tempo":1.04,"tr":-2,"temper":"martial","attempt":1},
  "范寻": {"family":"nanhai","motif":"1:1> 5,:0.5 3:0.5 5:1 2':1 | 1':1 6:1 1:2 |","lead":"brass1","answer":"pluck","tempo":1.058,"tr":-2,"temper":"martial","attempt":0},
  "混达摩": {"family":"nanhai","motif":"1:0.5> 2:0.5 6:1 1':1.5 2':0.5 | 6:1 3:1 1':2 |","lead":"reed","answer":"pluck","tempo":1.06,"tr":1,"temper":"martial","attempt":0},
  "范长": {"family":"nanhai","motif":"2':1.5> 6:0.5 1':1 6:1 | 1':0.5 3':0.5 6:1 6:2 |","lead":"brass1","answer":"pluck","tempo":1.044,"tr":2,"temper":"martial","attempt":0},
  "家翔梨": {"family":"nanhai","motif":"2':1 3':1 5:1 3:0.5 5:0.5 | 1':1 6:3~ |","lead":"pluck4","answer":"flute","tempo":0.948,"tr":2,"temper":"scholar","attempt":0},
  "潘杜娃": {"family":"nanhai","motif":"1':2~ 6:1^ 1':1 | 5:2 6:2 |","lead":"flute2","answer":"pluck","tempo":0.962,"tr":1,"temper":"scholar","attempt":0},
  "杜达般": {"family":"nanhai","motif":"6,:0.75> 6,:0.25 1:1 2:2 | 3:1 6:3 |","lead":"bow","answer":"pluck","tempo":1.026,"tr":0,"temper":"martial","attempt":0},
  "梅隆": {"family":"nanhai","motif":"2':0.5> 6:0.5 3:1 1:1.5 2:0.5 | 1:1 6,:1 6:2 |","lead":"bow","answer":"pluck","tempo":1.021,"tr":-1,"temper":"martial","attempt":1},
  "骠苏蒂": {"family":"nanhai","motif":"5,:1.5> 6,:0.5 1:1 5,:1 | 5,:0.5 5,:0.5 5,:1 5:2 |","lead":"brass1","answer":"pluck","tempo":1.022,"tr":-1,"temper":"martial","attempt":0},
  "毗那耶": {"family":"nanhai","motif":"1:1.5> 5:0.5 6:1 2:1 | 1:1 1:3 |","lead":"brass1","answer":"pluck","tempo":1.057,"tr":-1,"temper":"martial","attempt":0},
  "苏伐那": {"family":"nanhai","motif":"2':1> 6:1 5:0.5 2':0.5 1':1 | 6:1 6:3 |","lead":"bow","answer":"pluck","tempo":1.02,"tr":-2,"temper":"martial","attempt":2},
  "苏摩那": {"family":"nanhai","motif":"3:1.5> 1':0.5 6:1 3:1 | 5:1.5 6:0.5 1':2 |","lead":"bow","answer":"pluck","tempo":1.02,"tr":1,"temper":"martial","attempt":0},
  "那罗": {"family":"nanhai","motif":"1:1 5:0.5 3:0.5 5:2~ | 2:0.5 1:0.5 6,:1 1:2 |","lead":"pluck4","answer":"flute","tempo":0.968,"tr":1,"temper":"scholar","attempt":5},
  "阇耶": {"family":"nanhai","motif":"3:1 5:1 3:1 6:0.5 5:0.5 | 3:0.5 2:0.5 1:1 1:2~ |","lead":"pluck4","answer":"flute","tempo":0.945,"tr":2,"temper":"scholar","attempt":0},
  "提舍": {"family":"nanhai","motif":"2:1 3:1 5:2 | 1':1 6:1 1:2 |","lead":"pluck","answer":"flute","tempo":1.011,"tr":0,"temper":"statesman","attempt":3},
  "区栗": {"family":"nanhai","motif":"1:0.75> 3:0.25 5:1 3:2 | 1:1 3:1 1:2 |","lead":"brass1","answer":"pluck","tempo":1.047,"tr":-2,"temper":"martial","attempt":0},
  "范毗罗": {"family":"nanhai","motif":"5,:0.75> 1:0.25 2:1 6:2 | 5:1 3:1 5:2 |","lead":"bow","answer":"pluck","tempo":1.025,"tr":-2,"temper":"martial","attempt":0},
  "摩诃那": {"family":"nanhai","motif":"6:1 5:1 3:1 5:1 | 6:1 5:1 3:1 6:1 |","lead":"pluck","answer":"flute","tempo":0.988,"tr":2,"temper":"statesman","attempt":0},
  "补多罗": {"family":"nanhai","motif":"6:1.5> 5:0.5 3:1 5:1 | 6:1.5 3':0.5 6:2 |","lead":"reed","answer":"pluck","tempo":1.024,"tr":-1,"temper":"martial","attempt":0},
  "难陀": {"family":"nanhai","motif":"1:2 2:1 5,:1 | 3:1 1:3~ |","lead":"flute","answer":"pluck","tempo":0.959,"tr":2,"temper":"scholar","attempt":0},
  "苏利耶": {"family":"nanhai","motif":"3:0.5> 6,:0.5 5,:1 6,:1.5 1:0.5 | 2:1 6:1 1':2 |","lead":"bow","answer":"pluck","tempo":1.025,"tr":-1,"temper":"martial","attempt":0},
  "拘那罗": {"family":"nanhai","motif":"1':2 6:1 1':1 | 3:1 5:3~ |","lead":"flute2","answer":"pluck","tempo":0.97,"tr":0,"temper":"scholar","attempt":0},
  "麻余": {"family":"han3","motif":"1:0.75> 3:0.25 1:1 5,:2 | 3:1 1:3 |","lead":"reed","answer":"pluck","tempo":1.027,"tr":1,"temper":"martial","attempt":1},
  "公孙氏": {"family":"hua","motif":"5:1 6:1^ 2:2 | 6:1 3':1 2':1 5:1 |","lead":"flute","answer":"pluck","tempo":0.99,"tr":1,"temper":"statesman","attempt":1},
  "优寿": {"family":"han3","motif":"6,:2 1:1 2:1 | 5:1 1:1 6,:2 |","lead":"bow","answer":"pluck","tempo":0.996,"tr":-2,"temper":"statesman","attempt":0},
  "申辅": {"family":"han3","motif":"3:1 5:1 3:2 | 1':1 3':1 1':2 |","lead":"bow","answer":"pluck","tempo":0.992,"tr":0,"temper":"statesman","attempt":0},
  "赵匡": {"family":"han3","motif":"6:1 3':1 5:1 1':1 | 6:1 1':1 3:1 5:1 |","lead":"flute","answer":"pluck","tempo":1.005,"tr":2,"temper":"statesman","attempt":0},
  "骨正": {"family":"han3","motif":"1:0.5> 3:0.5 6:1 3:1.5 6,:0.5 | 2:1 5:1 1:2 |","lead":"reed","answer":"pluck","tempo":1.034,"tr":0,"temper":"martial","attempt":0},
  "勿稽子": {"family":"han3","motif":"5,:0.75> 6,:0.25 5,:1 5,:2 | 2:0.5 1:0.5 2:1 5:2 |","lead":"bow","answer":"pluck","tempo":1.041,"tr":2,"temper":"martial","attempt":0},
  "后女": {"family":"han3","motif":"1:1 2:1^ 1:1 2:0.5 1:0.5 | 6,:0.5 5,:0.5 1:1 1:2~ |","lead":"flute","answer":"pluck","tempo":0.961,"tr":-2,"temper":"scholar","attempt":0},
  "得来": {"family":"han3","motif":"1':1.5 5:0.5 6:1 1':1 | 2':2~ 5:2 |","lead":"flute","answer":"pluck","tempo":0.962,"tr":2,"temper":"scholar","attempt":1},
  "解宾": {"family":"han3","motif":"5:1.5> 2':0.5 5:1 1:1 | 6,:1.5 5,:0.5 5:2 |","lead":"brass1","answer":"pluck","tempo":1.039,"tr":0,"temper":"martial","attempt":0},
  "川上枭帅": {"family":"wa","motif":"4,:1.5> 7,:0.5 3:1 7,:1 | 4,:0.5 4,:0.5 1:1 4:2 |","lead":"reed","answer":"pluck","tempo":1.046,"tr":0,"temper":"martial","attempt":0},
  "厚鹿文": {"family":"wa","motif":"1':1.5> 4:0.5 1':1 4:1 | 7:0.5 6:0.5 1:1 6:2 |","lead":"reed","answer":"pluck","tempo":1.029,"tr":1,"temper":"martial","attempt":0},
  "伊支马": {"family":"wa","motif":"3':1.5 4:0.5 3:1 1:1 | 3:1 1:1 1':2 |","lead":"bow","answer":"pluck","tempo":1.006,"tr":-2,"temper":"statesman","attempt":0},
  "市乾鹿文": {"family":"wa","motif":"7:1 4:0.5^ 6:0.5 7:2~ | 1':2 6:2 |","lead":"pluck4","answer":"flute","tempo":0.957,"tr":-2,"temper":"scholar","attempt":0},
  "壹与": {"family":"wa","motif":"4:1 6:1^ 7:1 6:1 | 4:2 1':2 |","lead":"flute","answer":"pluck","tempo":1.013,"tr":1,"temper":"statesman","attempt":0},
  "日本武尊": {"family":"wa","motif":"1':0.5> 6:0.5 4:1 3:1.5 4:0.5 | 6:1 1':1 6:2 |","lead":"brass1","answer":"pluck","tempo":1.025,"tr":-2,"temper":"martial","attempt":0},
  "宫簀媛": {"family":"wa","motif":"3':1.5 1':0.5^ 3':1 6:1 | 4:2~ 1':2 |","lead":"flute","answer":"pluck","tempo":0.956,"tr":1,"temper":"scholar","attempt":0},
  "天日枪": {"family":"han3","motif":"2:0.5> 5:0.5 2':1 2':1.5 1':0.5 | 2':1 6:3 |","lead":"brass1","answer":"pluck","tempo":1.038,"tr":0,"temper":"martial","attempt":0},
  "柯最": {"family":"steppe","motif":"1:1> 2:1 1:0.5 6,:0.5 2:1 | 1:1 1:3 |","lead":"reed","answer":"pluck","tempo":1.055,"tr":1,"temper":"martial","attempt":0},
  "宴荔游": {"family":"steppe","motif":"6,:1> 1:0.5 3:0.5 6:1 1':1 | 2':0.5 3':0.5 2':1 6:2 |","lead":"reed","answer":"pluck","tempo":1.046,"tr":1,"temper":"martial","attempt":0},
  "慕容": {"family":"steppe","motif":"1':1> 2':0.5 3':0.5 6:1 5:1 | 2:1 5,:1 5:2 |","lead":"brass1","answer":"pluck","tempo":1.029,"tr":1,"temper":"martial","attempt":1},
  "阙居": {"family":"steppe","motif":"3:0.5> 5:0.5 3:1 5:1.5 2:0.5 | 5:1 1:3 |","lead":"reed","answer":"pluck","tempo":1.056,"tr":-1,"temper":"martial","attempt":0},
  "拓跋邻": {"family":"steppe","motif":"3:1.5 2:0.5 1:1 2:1 | 6,:1 1:1 3:1 1':1 |","lead":"bow","answer":"pluck","tempo":0.99,"tr":1,"temper":"statesman","attempt":4},
  "置鞬落罗": {"family":"steppe","motif":"3:0.5> 6:0.5 3':1 3':1.5 1':0.5 | 6:1 1:3 |","lead":"bow","answer":"pluck","tempo":1.039,"tr":-2,"temper":"martial","attempt":0},
  "木延": {"family":"steppe","motif":"2':1> 3':0.5 5:0.5 1':1 5:1 | 2:1 6:3 |","lead":"bow","answer":"pluck","tempo":1.055,"tr":2,"temper":"martial","attempt":1},
  "速侯": {"family":"steppe","motif":"5:1> 1':0.5 3':0.5 2':1 1':1 | 6:1.5 5:0.5 5:2 |","lead":"reed","answer":"pluck","tempo":1.033,"tr":2,"temper":"martial","attempt":0},
  "翟鹿": {"family":"steppe","motif":"6,:1.5> 1:0.5 3:1 2:1 | 1:0.5 5:0.5 1:1 6:2 |","lead":"reed","answer":"pluck","tempo":1.044,"tr":2,"temper":"martial","attempt":0},
  "阿热勒": {"family":"steppe","motif":"2':1.5> 3':0.5 6:1 3':1 | 6:1 2:1 6:2 |","lead":"reed","answer":"pluck","tempo":1.049,"tr":1,"temper":"martial","attempt":1},
  "昆屠": {"family":"steppe","motif":"3:1> 1':0.5 2':0.5 3':1 2':1 | 5:1 1:3 |","lead":"reed","answer":"pluck","tempo":1.024,"tr":-1,"temper":"martial","attempt":0},
  "森布鲁特斯": {"family":"nile","motif":"6,:1.5> 7,:0.5 2:1 5:1 | 1':1.5 4:0.5 6:2 |","lead":"brass1","answer":"pluck","tempo":1.046,"tr":2,"temper":"martial","attempt":0},
  "达图尼斯": {"family":"nile","motif":"5:0.5> 3:0.5 5:1 6:1.5 2':0.5 | 4:1 7:1 5:2 |","lead":"bow","answer":"pluck","tempo":1.042,"tr":1,"temper":"martial","attempt":0},
  "阿布拉托耶": {"family":"nile","motif":"1:1 2:1 1:2 | 3:1 4:1 1:2 |","lead":"pluck","answer":"flute","tempo":1.014,"tr":2,"temper":"statesman","attempt":2},
  "扎克尔纳斯": {"family":"nile","motif":"1:1.5> 7,:0.5 1:1 7,:1 | 4,:0.5 2:0.5 3:1 1:2 |","lead":"reed","answer":"pluck","tempo":1.025,"tr":-1,"temper":"martial","attempt":0},
  "哈斯巴": {"family":"nile","motif":"1':1 7:1 1':2 | 2':1 7:1 6:2 |","lead":"bow","answer":"pluck","tempo":0.995,"tr":2,"temper":"statesman","attempt":0},
  "特科里德": {"family":"nile","motif":"1:1> 2:0.5 1:0.5 3:1 1:1 | 4:0.5 2:0.5 1:1 1:2 |","lead":"bow","answer":"pluck","tempo":1.024,"tr":2,"temper":"martial","attempt":1},
  "瓦耶基耶": {"family":"nile","motif":"6:1.5 3:0.5 5:1 6:1 | 5:0.5 6:0.5 5:1 5:2~ |","lead":"pluck4","answer":"flute","tempo":0.964,"tr":1,"temper":"scholar","attempt":2},
  "阿曼尼耶": {"family":"nile","motif":"3:1 2:0.5 3:0.5 6:2~ | 5:2 1':2 |","lead":"flute2","answer":"pluck","tempo":0.941,"tr":-2,"temper":"scholar","attempt":0},
  "马蒂夫": {"family":"arabia","motif":"1:1> 2:0.5 4:0.5 3:1 7,:1 | 3:0.5 2:0.5 3:1 1:2 |","lead":"brass1","answer":"pluck","tempo":1.029,"tr":-1,"temper":"martial","attempt":0},
  "马西卡": {"family":"arabia","motif":"6,:1> 7,:1 6,:0.5 7,:0.5 6,:1 | 6,:0.5 6,:0.5 7,:1 6:2 |","lead":"brass1","answer":"pluck","tempo":1.047,"tr":0,"temper":"martial","attempt":0},
  "塞佩马津": {"family":"arabia","motif":"5:1.5> 4:0.5 6:1 2':1 | 3':1 5:1 5:2 |","lead":"reed","answer":"pluck","tempo":1.043,"tr":2,"temper":"martial","attempt":0},
  "德雷斯特": {"family":"north","motif":"1:1> 3:0.5 1:0.5 7,:1 2:1 | 1:1 1:3 |","lead":"reed","answer":"pluck","tempo":1.044,"tr":-2,"temper":"martial","attempt":1},
  "塔洛克": {"family":"north","motif":"1:0.75> 5,:0.25 2:1 3:2 | 7,:1.5 6,:0.5 1:2 |","lead":"bow","answer":"pluck","tempo":1.024,"tr":2,"temper":"martial","attempt":0},
  "艾利尔": {"family":"north","motif":"3:1.5> 4:0.5 5:1 2:1 | 7,:1.5 5,:0.5 1:2 |","lead":"brass1","answer":"pluck","tempo":1.042,"tr":2,"temper":"martial","attempt":2},
  "梅芙": {"family":"north","motif":"1:1.5 7,:0.5^ 6,:1 7,:1 | 3:2~ 1:2 |","lead":"flute2","answer":"pluck","tempo":0.965,"tr":2,"temper":"scholar","attempt":6},
  "卢格德": {"family":"north","motif":"3:0.5> 5:0.5 3:1 5:1.5 7:0.5 | 6:0.5 5:0.5 6:1 1':2 |","lead":"reed","answer":"pluck","tempo":1.031,"tr":1,"temper":"martial","attempt":1},
  "戈尔": {"family":"north","motif":"6,:0.75> 7,:0.25 2:1 5:2 | 1':0.5 5:0.5 1':1 6:2 |","lead":"bow","answer":"pluck","tempo":1.049,"tr":-1,"temper":"martial","attempt":0},
  "贝内": {"family":"north","motif":"6,:1> 6,:1 7,:0.5 1:0.5 6,:1 | 7,:1 1:1 6:2 |","lead":"bow","answer":"pluck","tempo":1.046,"tr":2,"temper":"martial","attempt":0},
  "齐亚": {"family":"north","motif":"2:1 5:1^ 1':2 | 5:1 2:1 1:2 |","lead":"flute","answer":"pluck","tempo":0.996,"tr":1,"temper":"statesman","attempt":1},
  "纳托波鲁斯": {"family":"north","motif":"5:1.5> 6:0.5 4:1 7:1 | 1':0.5 2':0.5 4:1 5:2 |","lead":"reed","answer":"pluck","tempo":1.056,"tr":-1,"temper":"martial","attempt":1},
  "德里尔吉萨": {"family":"north","motif":"1':0.5> 2':0.5 5:1 6:1.5 7:0.5 | 5:1.5 4:0.5 6:2 |","lead":"brass1","answer":"pluck","tempo":1.049,"tr":-1,"temper":"martial","attempt":0},
  "克尼瓦": {"family":"north","motif":"1:1.5> 7,:0.5 3:1 7,:1 | 5,:0.5 4,:0.5 3:1 1:2 |","lead":"bow","answer":"pluck","tempo":1.057,"tr":1,"temper":"martial","attempt":0},
  "阿尔盖特": {"family":"north","motif":"6:1.5> 2':0.5 3':1 1':1 | 4:1 6:1 6:2 |","lead":"reed","answer":"pluck","tempo":1.056,"tr":1,"temper":"martial","attempt":0},
  "贡特里克": {"family":"north","motif":"1:0.5> 5,:0.5 3:1 4:1.5 3:0.5 | 2:1 1:3 |","lead":"brass1","answer":"pluck","tempo":1.05,"tr":2,"temper":"martial","attempt":2},
  "加达里克": {"family":"north","motif":"5:1> 1':1 7:0.5 3':0.5 5:1 | 4:1 5:3 |","lead":"bow","answer":"pluck","tempo":1.056,"tr":2,"temper":"martial","attempt":0},
  "巴塔里乌斯": {"family":"north","motif":"1:0.75> 7,:0.25 2:1 1:2 | 4:1 3:1 1:2 |","lead":"reed","answer":"pluck","tempo":1.053,"tr":0,"temper":"martial","attempt":0},
  "塔尔布斯": {"family":"north","motif":"5,:1.5> 5,:0.5 5,:1 7,:1 | 5,:1.5 5,:0.5 5:2 |","lead":"brass1","answer":"pluck","tempo":1.048,"tr":2,"temper":"martial","attempt":0},
  "维尔德里克": {"family":"north","motif":"3:1> 2:0.5 5:0.5 6:1 2':1 | 3':1 3':1 1':2 |","lead":"reed","answer":"pluck","tempo":1.048,"tr":-1,"temper":"martial","attempt":0},
  "希尔迪蒙德": {"family":"north","motif":"1:0.5> 6,:0.5 7,:1 1:1.5 7,:0.5 | 1:1 1:3 |","lead":"bow","answer":"pluck","tempo":1.052,"tr":-1,"temper":"martial","attempt":0},
  "克罗库斯": {"family":"north","motif":"3:0.75> 4:0.25 5:1 6:2 | 2':1 3':1 1':2 |","lead":"brass1","answer":"pluck","tempo":1.028,"tr":0,"temper":"martial","attempt":0},
  "科提斯": {"family":"steppe","motif":"1':1.5> 3':0.5 1':1 5:1 | 2:0.5 6,:0.5 2:1 5:2 |","lead":"bow","answer":"pluck","tempo":1.04,"tr":1,"temper":"martial","attempt":0},
  "法尔达诺": {"family":"steppe","motif":"5,:0.75> 5,:0.25 6,:1 3:2 | 5:1 5:3 |","lead":"bow","answer":"pluck","tempo":1.023,"tr":-1,"temper":"martial","attempt":0},
  "佐尔提内": {"family":"steppe","motif":"6,:1> 6,:0.5 1:0.5 3:1 5:1 | 6:0.5 1':0.5 3:1 6:2 |","lead":"brass1","answer":"pluck","tempo":1.029,"tr":-1,"temper":"martial","attempt":0},
  "阿达拉克": {"family":"steppe","motif":"2':1.5> 5:0.5 6:1 1':1 | 2':1.5 3':0.5 6:2 |","lead":"brass1","answer":"pluck","tempo":1.043,"tr":2,"temper":"martial","attempt":1},
  "伊宁提迈": {"family":"steppe","motif":"5:0.5> 1':0.5 3:1 1:1.5 5,:0.5 | 1:1 5:3 |","lead":"bow","answer":"pluck","tempo":1.059,"tr":1,"temper":"martial","attempt":1},
  "巴达格": {"family":"steppe","motif":"1':0.75> 3':0.25 2':1 1':2 | 5:1 3:1 5:2 |","lead":"reed","answer":"pluck","tempo":1.053,"tr":1,"temper":"martial","attempt":0},
  "绍阿斯普": {"family":"steppe","motif":"6,:0.75> 1:0.25 3:1 5:2 | 2':1.5 3':0.5 6:2 |","lead":"brass1","answer":"pluck","tempo":1.06,"tr":-2,"temper":"martial","attempt":0},
  "内克坦": {"family":"north","motif":"1:0.75> 7,:0.25 1:1 3:2 | 2:1 1:1 1:2 |","lead":"bow","answer":"pluck","tempo":1.029,"tr":2,"temper":"martial","attempt":1},
  "阿德加": {"family":"north","motif":"3:0.75> 2:0.25 7,:1 4,:2 | 2:1 1:3 |","lead":"reed","answer":"pluck","tempo":1.058,"tr":-2,"temper":"martial","attempt":1},
  "皮帕": {"family":"north","motif":"1':1.5 7:0.5^ 6:1 7:1 | 1':0.5 7:0.5 6:1 6:2~ |","lead":"flute","answer":"pluck","tempo":0.972,"tr":-1,"temper":"scholar","attempt":1},
  "维杜阿留": {"family":"north","motif":"6,:0.75> 6,:0.25 2:1 6,:2 | 7,:1 6,:1 6:2 |","lead":"brass1","answer":"pluck","tempo":1.049,"tr":1,"temper":"martial","attempt":0},
  "斯帕迪奈": {"family":"steppe","motif":"1':1.5> 2':0.5 3':1 5:1 | 6:0.5 3':0.5 1':1 5:2 |","lead":"bow","answer":"pluck","tempo":1.035,"tr":2,"temper":"martial","attempt":0},
  "瓦旦": {"family":"nanhai","motif":"5,:1> 5,:0.5 5,:0.5 5,:1 5,:1 | 2:1 5:3 |","lead":"bow","answer":"pluck","tempo":1.06,"tr":2,"temper":"martial","attempt":0},
  "尤干": {"family":"nanhai","motif":"5,:0.5> 6,:0.5 1:1 5:1.5 2':0.5 | 5:1.5 6:0.5 5:2 |","lead":"brass1","answer":"pluck","tempo":1.035,"tr":-2,"temper":"martial","attempt":0},
  "巴奈": {"family":"nanhai","motif":"1':1 6:1^ 1':1 2':0.5 3':0.5 | 5:1 6:3~ |","lead":"flute2","answer":"pluck","tempo":0.954,"tr":2,"temper":"scholar","attempt":0},
  "达利": {"family":"nanhai","motif":"1:1.5> 2:0.5 6:1 5:1 | 1':1 6:1 1':2 |","lead":"brass1","answer":"pluck","tempo":1.033,"tr":-2,"temper":"martial","attempt":0},
  "高定": {"family":"hua","motif":"6,:1.5> 6,:0.5 1:1 5:1 | 2':1 5:1 6:2 |","lead":"reed","answer":"pluck","tempo":1.03,"tr":2,"temper":"martial","attempt":2},
  "冬逢": {"family":"hua","motif":"2':1.5> 1':0.5 5:1 6:1 | 3:1 6:3 |","lead":"reed","answer":"pluck","tempo":1.03,"tr":0,"temper":"martial","attempt":2},
  "狼路": {"family":"hua","motif":"5,:0.5> 5,:0.5 6,:1 5,:1.5 2:0.5 | 5,:1.5 2:0.5 5:2 |","lead":"reed","answer":"pluck","tempo":1.031,"tr":0,"temper":"martial","attempt":0},
  "弥马升": {"family":"wa","motif":"4:1 6:1 4:1 1':1 | 4:1 3:1 1':2 |","lead":"bow","answer":"pluck","tempo":0.987,"tr":2,"temper":"statesman","attempt":0},
  "武振熊": {"family":"wa","motif":"4,:1> 4,:1 4,:0.5 4,:0.5 7,:1 | 6,:1 4:3 |","lead":"reed","answer":"pluck","tempo":1.02,"tr":2,"temper":"martial","attempt":0},
  "吉备鸭别": {"family":"wa","motif":"4:0.5> 6:0.5 7:1 3':1.5 4:0.5 | 7,:1.5 3:0.5 4:2 |","lead":"reed","answer":"pluck","tempo":1.023,"tr":2,"temper":"martial","attempt":1},
  "羽白熊鹫": {"family":"wa","motif":"1':0.5> 3':0.5 6:1 1':1.5 7:0.5 | 4:1 7,:1 6:2 |","lead":"bow","answer":"pluck","tempo":1.045,"tr":-2,"temper":"martial","attempt":0},
  "夏羽": {"family":"wa","motif":"7:0.5> 6:0.5 7:1 6:1.5 7:0.5 | 3:1 4:1 4:2 |","lead":"bow","answer":"pluck","tempo":1.049,"tr":-1,"temper":"martial","attempt":0},
  "荒田别": {"family":"wa","motif":"1':0.5> 3':0.5 6:1 1':1.5 4:0.5 | 1':1.5 7:0.5 6:2 |","lead":"reed","answer":"pluck","tempo":1.057,"tr":2,"temper":"martial","attempt":0},
  "弟橘媛": {"family":"wa","motif":"1':1 3':0.5^ 4:0.5 6:2~ | 7:1 1':1 1':2 |","lead":"flute","answer":"pluck","tempo":0.97,"tr":-2,"temper":"scholar","attempt":0},
  "大中姬": {"family":"wa","motif":"1':2 3':1^ 4:1 | 3:1 7:1 4:1 6:1 |","lead":"flute","answer":"pluck","tempo":1.008,"tr":0,"temper":"statesman","attempt":0},
  "恩迪比斯": {"family":"nile","motif":"5:1> 4:1 5:0.5 3:0.5 4:1 | 6:0.5 4:0.5 5:1 5:2 |","lead":"brass1","answer":"pluck","tempo":1.024,"tr":-1,"temper":"martial","attempt":2},
  "法拉克森": {"family":"arabia","motif":"1:1> 2:1 4:0.5 7:0.5 1':1 | 5:0.5 4:0.5 3:1 1:2 |","lead":"brass1","answer":"pluck","tempo":1.06,"tr":0,"temper":"martial","attempt":0},
  "阿玛尼塔萨": {"family":"nile","motif":"1:1 7,:1^ 1:1 7,:0.5 1:0.5 | 5,:2~ 1:2 |","lead":"pluck4","answer":"flute","tempo":0.942,"tr":2,"temper":"scholar","attempt":4},
  "阿玛塔斯塔": {"family":"nile","motif":"1:1 2:1^ 3:1 2:1 | 1:1 7,:1 1:2 |","lead":"bow","answer":"pluck","tempo":0.983,"tr":2,"temper":"statesman","attempt":0},
  "朱士行": {"family":"hua","motif":"6:1 5:1 3:1 2:0.5 6,:0.5 | 1:0.5 6,:0.5 6,:1 6:2~ |","lead":"flute2","answer":"pluck","tempo":0.952,"tr":0,"temper":"scholar","attempt":1},
  "东国公主": {"family":"hua","motif":"1:1 3:0.5^ 1:0.5 6,:2~ | 1:1 6,:1 1:2 |","lead":"flute2","answer":"pluck","tempo":0.948,"tr":1,"temper":"scholar","attempt":0},
  "苏普丽雅": {"family":"oasis","motif":"1:2~ 7,:1^ 6,:1 | 7,:1 5,:1 1:2 |","lead":"flute2","answer":"pluck","tempo":0.957,"tr":0,"temper":"scholar","attempt":0},
  "定兴": {"family":"oasis","motif":"5:1 6:1 #4:1 5:1 | #4:1 5:1 #4:1 5:1 |","lead":"pluck","answer":"flute","tempo":0.999,"tr":-1,"temper":"statesman","attempt":4},
  "无叉罗": {"family":"oasis","motif":"2:1 3:0.5 #4:0.5 5:2~ | 1':0.5 6:0.5 3:1 1:2 |","lead":"flute2","answer":"pluck","tempo":0.944,"tr":-1,"temper":"scholar","attempt":3},
  "普拉布达玛": {"family":"indic","motif":"5:1 3:1^ 1:2 | 6,:1 7,:1 1:1 5:1 |","lead":"pluck","answer":"flute","tempo":1.008,"tr":0,"temper":"statesman","attempt":0},
  "罗珊娜": {"family":"indic","motif":"2:1.5 1:0.5^ 6,:1 1:1 | 2:1 3:1 1:2~ |","lead":"pluck4","answer":"flute","tempo":0.957,"tr":-2,"temper":"scholar","attempt":2},
  "巴戈法恩": {"family":"indic","motif":"3:0.75> 5:0.25 7:1 1':2 | 5:1.5 3:0.5 1':2 |","lead":"brass1","answer":"pluck","tempo":1.047,"tr":-2,"temper":"martial","attempt":0},
  "昙柯迦罗": {"family":"indic","motif":"7:1.5 1':0.5 2':1 7:1 | 6:1 5:3~ |","lead":"flute2","answer":"pluck","tempo":0.959,"tr":0,"temper":"scholar","attempt":0},
  "刘猛": {"family":"steppe","motif":"6:1> 1':1 2':0.5 3':0.5 1':1 | 2':0.5 1':0.5 5:1 6:2 |","lead":"reed","answer":"pluck","tempo":1.045,"tr":-1,"temper":"martial","attempt":0},
  "沙漠汗": {"family":"steppe","motif":"3:1 6:0.5 1':0.5 2':2~ | 3':0.5 2':0.5 3':1 1':2 |","lead":"pluck4","answer":"flute","tempo":0.952,"tr":-1,"temper":"scholar","attempt":0},
  "窦氏": {"family":"steppe","motif":"2:1 1:1^ 2:1 5,:1 | 6,:1 2:1 1:2 |","lead":"flute","answer":"pluck","tempo":0.985,"tr":-1,"temper":"statesman","attempt":3},
  "天女": {"family":"steppe","motif":"6:2~ 5:1^ 3:1 | 5:0.5 1':0.5 2':1 5:2 |","lead":"flute2","answer":"pluck","tempo":0.963,"tr":-1,"temper":"scholar","attempt":1},
  "段日陆眷": {"family":"steppe","motif":"3:1.5> 5:0.5 3:1 5:1 | 1':1.5 6:0.5 1':2 |","lead":"bow","answer":"pluck","tempo":1.037,"tr":0,"temper":"martial","attempt":0},
  "慕容涉归": {"family":"steppe","motif":"6,:1> 6,:0.5 3:0.5 2:1 1:1 | 2:1 6,:1 6:2 |","lead":"brass1","answer":"pluck","tempo":1.046,"tr":1,"temper":"martial","attempt":0},
  "杜什法丽": {"family":"arabia","motif":"1:1 2:1^ 5:1 1':1 | 2':1 3':1 1':2 |","lead":"pluck","answer":"flute","tempo":1.012,"tr":0,"temper":"statesman","attempt":0},
  "沙尔玛特": {"family":"arabia","motif":"6:1 5:1^ 6:2 | 4:1 5:1 3:1 5:1 |","lead":"pluck","answer":"flute","tempo":1.014,"tr":-2,"temper":"statesman","attempt":6},
  "扎芭": {"family":"arabia","motif":"6:2~ 5:1^ 4:1 | 3:0.5 2:0.5 1:1 6:2 |","lead":"pluck4","answer":"flute","tempo":0.963,"tr":-1,"temper":"scholar","attempt":2},
  "拉卡什": {"family":"arabia","motif":"7:1 1':1^ 7:1 5:0.5 6:0.5 | 3:2~ 5:2 |","lead":"pluck4","answer":"flute","tempo":0.968,"tr":0,"temper":"scholar","attempt":2},
  "卡西尔": {"family":"arabia","motif":"7:1 1':0.5 7:0.5 2':2~ | 3':1 2':1 6:2 |","lead":"flute","answer":"pluck","tempo":0.948,"tr":0,"temper":"scholar","attempt":0},
  "奥塔西利娅": {"family":"roman","motif":"6:1.5 7:0.5^ 1':1 4:1 | 3:1 6:3 |","lead":"flute","answer":"pluck","tempo":1.014,"tr":-2,"temper":"statesman","attempt":0},
  "迪尔米德": {"family":"north","motif":"1:0.75> 4:0.25 7:1 1':2 | 3':1.5 3':0.5 1':2 |","lead":"reed","answer":"pluck","tempo":1.042,"tr":1,"temper":"martial","attempt":0},
  "格拉妮娅": {"family":"north","motif":"1:2~ 7,:1^ 1:1 | 2:0.5 3:0.5 1:1 1:2 |","lead":"pluck4","answer":"flute","tempo":0.961,"tr":-2,"temper":"scholar","attempt":1},
  "奥辛": {"family":"north","motif":"3:1 4:1 5:1 6:0.5 5:0.5 | 6:1 7:1 1':2~ |","lead":"pluck4","answer":"flute","tempo":0.963,"tr":-2,"temper":"scholar","attempt":2},
  "奥斯特哥塔": {"family":"north","motif":"7:1.5> 6:0.5 7:1 2':1 | 4:1 3:1 5:2 |","lead":"reed","answer":"pluck","tempo":1.022,"tr":-2,"temper":"martial","attempt":0},
  "瓦卢布尔格": {"family":"north","motif":"5:2~ 6:1^ 5:1 | 6:0.5 4:0.5 5:1 5:2 |","lead":"flute","answer":"pluck","tempo":0.979,"tr":-1,"temper":"scholar","attempt":7},
  "扎林娜": {"family":"steppe","motif":"5:0.5> 1':0.5 5:1 3:1.5 5:0.5 | 3:1.5 2:0.5 5:2 |","lead":"brass1","answer":"pluck","tempo":1.056,"tr":-1,"temper":"martial","attempt":0},
  "赵氏贞": {"family":"nanhai","motif":"1:0.75> 2:0.25 6:1 1':2 | 2':0.5 1':0.5 3':1 1':2 |","lead":"brass1","answer":"pluck","tempo":1.041,"tr":1,"temper":"martial","attempt":0},
  "赵国达": {"family":"nanhai","motif":"2':0.75> 6:0.25 3:1 1:2 | 2:1 6:3 |","lead":"reed","answer":"pluck","tempo":1.024,"tr":0,"temper":"martial","attempt":0},
  "柳叶": {"family":"nanhai","motif":"5:1 6:0.5^ 3':0.5 5:2~ | 1':1 6:1 5:2 |","lead":"pluck4","answer":"flute","tempo":0.968,"tr":1,"temper":"scholar","attempt":0},
  "康泰": {"family":"hua","motif":"1':2~ 2':1 1':1 | 3':0.5 5:0.5 2:1 5:2 |","lead":"flute","answer":"pluck","tempo":0.951,"tr":-2,"temper":"scholar","attempt":1},
  "康僧会": {"family":"indic","motif":"6:1 5:1 #4:1 3:0.5 #4:0.5 | 5:1 6:1 5:2~ |","lead":"flute","answer":"pluck","tempo":0.97,"tr":0,"temper":"scholar","attempt":2},
  "玛尼梅加莱": {"family":"indic","motif":"2:2~ #4:1^ 3:1 | #4:0.5 5:0.5 #4:1 1:2 |","lead":"pluck4","answer":"flute","tempo":0.967,"tr":0,"temper":"scholar","attempt":2},
  "玛达维": {"family":"indic","motif":"1':1.5 #4:0.5^ 5:1 3:1 | #4:0.5 3:0.5 2:1 6:2~ |","lead":"flute2","answer":"pluck","tempo":0.947,"tr":2,"temper":"scholar","attempt":1},
  "科瓦兰": {"family":"indic","motif":"3:1> 6:0.5 7:0.5 2':1 3':1 | 3':1.5 7:0.5 1':2 |","lead":"reed","answer":"pluck","tempo":1.047,"tr":2,"temper":"martial","attempt":1},
  "鲁德拉达拉": {"family":"indic","motif":"5:1 7:1^ 1':2 | 7:2 5:2 |","lead":"bow","answer":"pluck","tempo":1.007,"tr":0,"temper":"statesman","attempt":2},
  "霍兰泽姆": {"family":"persia","motif":"7:1.5 2':0.5^ 6:1 1':1 | 7:2 5:2 |","lead":"bow","answer":"pluck","tempo":1.008,"tr":-2,"temper":"statesman","attempt":1},
  "阿杜娜希德": {"family":"persia","motif":"1:1 2:0.5^ 1:0.5 7,:2~ | 6,:0.5 5,:0.5 4,:1 1:2 |","lead":"pluck4","answer":"flute","tempo":0.975,"tr":2,"temper":"scholar","attempt":0},
  "卡尔提尔": {"family":"persia","motif":"6:2~ 1':1 7:1 | 2':0.5 3':0.5 5:1 5:2 |","lead":"pluck4","answer":"flute","tempo":0.948,"tr":2,"temper":"scholar","attempt":6},
  "霍尔米兹德": {"family":"persia","motif":"1:0.75> 7,:0.25 1:1 5,:2 | 4,:1.5 1:0.5 1:2 |","lead":"bow","answer":"pluck","tempo":1.034,"tr":-2,"temper":"martial","attempt":0},
  "公孙渊": {"family":"hua","motif":"2':1 5:1 6:1 1':0.5 2':0.5 | 1':2~ 6:2 |","lead":"flute","answer":"pluck","tempo":0.973,"tr":1,"temper":"scholar","attempt":3},
  "卑衍": {"family":"hua","motif":"6,:0.5> 1:0.5 6,:1 6,:1.5 2:0.5 | 1:1.5 6,:0.5 6:2 |","lead":"bow","answer":"pluck","tempo":1.021,"tr":2,"temper":"martial","attempt":0},
  "慕贞": {"family":"han3","motif":"1:1.5 3:0.5^ 5:1 3:1 | 1':1 6:1 2:1 1:1 |","lead":"pluck","answer":"flute","tempo":0.985,"tr":-1,"temper":"statesman","attempt":0},
  "好仇": {"family":"han3","motif":"1:2 2:1^ 3:1 | 5:1 6:1 2':1 1':1 |","lead":"pluck","answer":"flute","tempo":1.003,"tr":-2,"temper":"statesman","attempt":0},
  "依虑": {"family":"han3","motif":"2:1 6,:1 1:1 6,:1 | 1:2 1:2 |","lead":"pluck","answer":"flute","tempo":0.993,"tr":-2,"temper":"statesman","attempt":0},
  "佩尔佩图阿": {"family":"roman","motif":"1':1 4:1^ 3:1 4:0.5 5:0.5 | 6:0.5 5:0.5 4:1 6:2~ |","lead":"flute2","answer":"pluck","tempo":0.972,"tr":-1,"temper":"scholar","attempt":0},
  "波鲁克斯": {"family":"roman","motif":"7:1 1':1 5:1 1':0.5 7:0.5 | 6:1 6:3~ |","lead":"pluck4","answer":"flute","tempo":0.962,"tr":-2,"temper":"scholar","attempt":1},
  "巴拉特斯": {"family":"arabia","motif":"1:2~ 2:1 1:1 | 7,:0.5 3:0.5 2:1 1:2 |","lead":"flute","answer":"pluck","tempo":0.979,"tr":0,"temper":"scholar","attempt":2},
  "蕾吉娜": {"family":"north","motif":"3:1.5 1:0.5^ 2:1 1:1 | 7,:1 4,:1 3:1 1:1 |","lead":"bow","answer":"pluck","tempo":1.009,"tr":-2,"temper":"statesman","attempt":1},
  "伊利拉森": {"family":"arabia","motif":"1':0.75> 2':0.25 3':1 1':2 | 2':1 3':1 6:2 |","lead":"reed","answer":"pluck","tempo":1.059,"tr":0,"temper":"martial","attempt":0},
  "瓦格尼约": {"family":"north","motif":"1:0.75> 2:0.25 4:1 5:2 | 6:1.5 2':0.5 1':2 |","lead":"bow","answer":"pluck","tempo":1.022,"tr":2,"temper":"martial","attempt":0},
  "尼提约": {"family":"north","motif":"1:0.75> 5,:0.25 4,:1 5,:2 | 7,:1 4,:1 1:2 |","lead":"bow","answer":"pluck","tempo":1.057,"tr":1,"temper":"martial","attempt":0},
  "拉古泽瓦": {"family":"north","motif":"5,:1> 6,:1 2:0.5 1:0.5 3:1 | 5:1 2:1 5:2 |","lead":"brass1","answer":"pluck","tempo":1.057,"tr":-1,"temper":"martial","attempt":0},
  "五十迹手": {"family":"wa","motif":"1':1 3':1 6:1 4:1 | 1:1 1:1 1':2 |","lead":"bow","answer":"pluck","tempo":1.013,"tr":2,"temper":"statesman","attempt":2},
  "熊鳄": {"family":"wa","motif":"1':1> 4:0.5 6:0.5 3':1 4:1 | 1:1 1:1 1':2 |","lead":"brass1","answer":"pluck","tempo":1.023,"tr":2,"temper":"martial","attempt":0},
  "曹丕": {"family":"hua","motif":"6:1.5 1':0.5 6:1 1':1 | 6:1 1':1 6:2 |","lead":"pluck","answer":"flute","tempo":0.995,"tr":1,"temper":"statesman","attempt":0},
  "曹彰": {"family":"hua","motif":"1:1> 6,:1 1:0.5 3:0.5 1':1 | 3':0.5 2':0.5 6:1 1':2 |","lead":"reed","answer":"pluck","tempo":1.023,"tr":-2,"temper":"martial","attempt":0},
  "曹植": {"family":"hua","motif":"2':1 3':1 5:1 6:0.5 2:0.5 | 3:1 6:3~ |","lead":"flute","answer":"pluck","tempo":0.953,"tr":0,"temper":"scholar","attempt":1},
  "曹昂": {"family":"hua","motif":"3:1> 5:0.5 3:0.5 5:1 6:1 | 3':1 1':3 |","lead":"brass1","answer":"pluck","tempo":1.024,"tr":-1,"temper":"martial","attempt":1},
  "曹纯": {"family":"hua","motif":"3:0.5> 2:0.5 3:1 1':1.5 2':0.5 | 3':1 6:1 1:2 |","lead":"reed","answer":"pluck","tempo":1.038,"tr":0,"temper":"martial","attempt":0},
  "曹休": {"family":"hua","motif":"1':1> 3':1 2':0.5 3':0.5 6:1 | 3':1 5:1 5:2 |","lead":"reed","answer":"pluck","tempo":1.023,"tr":-2,"temper":"martial","attempt":0},
  "曹真": {"family":"hua","motif":"1:1.5> 5:0.5 3:1 1':1 | 3':1 3':1 1':2 |","lead":"bow","answer":"pluck","tempo":1.052,"tr":2,"temper":"martial","attempt":0},
  "曹爽": {"family":"hua","motif":"5:1.5 6:0.5 3:1 5:1 | 1':1 6:1 5:1 5:1 |","lead":"bow","answer":"pluck","tempo":0.996,"tr":2,"temper":"statesman","attempt":0},
  "曹叡": {"family":"hua","motif":"2:1.5 5:0.5 2:1 1:1 | 6,:1 1:3~ |","lead":"flute","answer":"pluck","tempo":0.955,"tr":-1,"temper":"scholar","attempt":0},
  "曹髦": {"family":"hua","motif":"3:1 1':1 2':1 3':0.5 3':0.5 | 2':1 3':1 1':2~ |","lead":"flute2","answer":"pluck","tempo":0.977,"tr":-2,"temper":"scholar","attempt":2},
  "夏侯尚": {"family":"hua","motif":"1':0.75> 3':0.25 2':1 3':2 | 1':1 2':1 5:2 |","lead":"reed","answer":"pluck","tempo":1.039,"tr":2,"temper":"martial","attempt":0},
  "夏侯玄": {"family":"hua","motif":"1:1 2:1 3:1 2:0.5 6,:0.5 | 1:1 1:3~ |","lead":"pluck4","answer":"flute","tempo":0.957,"tr":1,"temper":"scholar","attempt":0},
  "夏侯霸": {"family":"hua","motif":"6:1> 2':0.5 3':0.5 1':1 5:1 | 3:1.5 6:0.5 6:2 |","lead":"bow","answer":"pluck","tempo":1.056,"tr":-1,"temper":"martial","attempt":1},
  "夏侯楙": {"family":"hua","motif":"5:2 2':1 1':1 | 2':1 6:1 5:2 |","lead":"bow","answer":"pluck","tempo":1.009,"tr":1,"temper":"statesman","attempt":3},
  "卞夫人": {"family":"hua","motif":"1':1 3':1^ 2':1 3':1 | 6:1 5:3 |","lead":"flute","answer":"pluck","tempo":1.019,"tr":-1,"temper":"statesman","attempt":1},
  "甄氏": {"family":"hua","motif":"2':1.5 3':0.5^ 5:1 6:1 | 1':0.5 6:0.5 3:1 6:2~ |","lead":"pluck4","answer":"flute","tempo":0.968,"tr":2,"temper":"scholar","attempt":5},
  "郭女王": {"family":"hua","motif":"3:1 5:1^ 1':1 2':0.5 5:0.5 | 6:1 5:1 1':2~ |","lead":"flute2","answer":"pluck","tempo":0.948,"tr":2,"temper":"scholar","attempt":9},
  "伏寿": {"family":"hua","motif":"1:1 2:1^ 6,:2 | 5,:1 3:1 1:2 |","lead":"flute","answer":"pluck","tempo":1.019,"tr":2,"temper":"statesman","attempt":0},
  "陈群": {"family":"hua","motif":"2:2 3:1 5:1 | 2':1 6:1 1:2 |","lead":"pluck","answer":"flute","tempo":1.013,"tr":2,"temper":"statesman","attempt":1},
  "刘晔": {"family":"hua","motif":"1':1 2':0.5 6:0.5 1':2~ | 6:0.5 5:0.5 3:1 6:2 |","lead":"pluck4","answer":"flute","tempo":0.961,"tr":0,"temper":"scholar","attempt":2},
  "蒋济": {"family":"hua","motif":"1':1 3':0.5 2':0.5 3':2~ | 5:1 3:1 6:2 |","lead":"flute","answer":"pluck","tempo":0.974,"tr":2,"temper":"scholar","attempt":0},
  "董昭": {"family":"hua","motif":"1':1 2':0.5 1':0.5 6:2~ | 1':1 3':1 6:2 |","lead":"flute","answer":"pluck","tempo":0.956,"tr":0,"temper":"scholar","attempt":1},
  "毛玠": {"family":"hua","motif":"2:1 6,:1 1:1 2:1 | 6,:1 1:3 |","lead":"pluck","answer":"flute","tempo":1.015,"tr":-1,"temper":"statesman","attempt":5},
  "任峻": {"family":"hua","motif":"6:1.5 1':0.5 3':1 2':1 | 1':1 5:1 6:1 5:1 |","lead":"bow","answer":"pluck","tempo":1.016,"tr":1,"temper":"statesman","attempt":0},
  "枣祗": {"family":"hua","motif":"2':1 5:1 6:2 | 5:1 3:1 6:2 |","lead":"pluck","answer":"flute","tempo":1.007,"tr":-1,"temper":"statesman","attempt":3},
  "韩浩": {"family":"hua","motif":"5:0.75> 2:0.25 1:1 3:2 | 2:1 5:3 |","lead":"bow","answer":"pluck","tempo":1.044,"tr":1,"temper":"martial","attempt":1},
  "史涣": {"family":"hua","motif":"3:0.5> 1:0.5 3:1 5:1.5 6:0.5 | 1':1.5 6:0.5 1:2 |","lead":"bow","answer":"pluck","tempo":1.022,"tr":2,"temper":"martial","attempt":3},
  "吕虔": {"family":"hua","motif":"3:0.75> 1:0.25 6,:1 2:2 | 5,:1 1:3 |","lead":"bow","answer":"pluck","tempo":1.041,"tr":1,"temper":"martial","attempt":1},
  "朱灵": {"family":"hua","motif":"1:1.5> 6,:0.5 2:1 6,:1 | 1:1 1:3 |","lead":"bow","answer":"pluck","tempo":1.056,"tr":2,"temper":"martial","attempt":0},
  "刘延": {"family":"hua","motif":"3:1> 5:1 1':0.5 3:0.5 5:1 | 3:0.5 2:0.5 3:1 1:2 |","lead":"bow","answer":"pluck","tempo":1.021,"tr":0,"temper":"martial","attempt":0},
  "刘馥": {"family":"hua","motif":"6:2 3:1 5:1 | 3:1 1':1 2':1 6:1 |","lead":"bow","answer":"pluck","tempo":1.019,"tr":0,"temper":"statesman","attempt":1},
  "温恢": {"family":"hua","motif":"6:2 5:1 3:1 | 1:2 5:2 |","lead":"pluck","answer":"flute","tempo":0.989,"tr":0,"temper":"statesman","attempt":1},
  "梁习": {"family":"hua","motif":"6:1.5 1':0.5 6:1 3:1 | 1':1 5:1 2:1 6:1 |","lead":"pluck","answer":"flute","tempo":0.996,"tr":0,"temper":"statesman","attempt":0},
  "张既": {"family":"hua","motif":"2':1 3':1 2':2 | 6:1 5:1 6:2 |","lead":"flute","answer":"pluck","tempo":1.006,"tr":-2,"temper":"statesman","attempt":0},
  "贾逵": {"family":"hua","motif":"6:1 3':1 5:2 | 3:2 6:2 |","lead":"flute","answer":"pluck","tempo":1.002,"tr":0,"temper":"statesman","attempt":0},
  "杜畿": {"family":"hua","motif":"2':1 3':1 2':1 1':1 | 3':1 2':1 1':1 6:1 |","lead":"pluck","answer":"flute","tempo":0.992,"tr":2,"temper":"statesman","attempt":1},
  "郑浑": {"family":"hua","motif":"2:1 1:1 5:2 | 2:1 1:3 |","lead":"pluck","answer":"flute","tempo":0.985,"tr":-2,"temper":"statesman","attempt":6},
  "赵俨": {"family":"hua","motif":"3:1.5 2:0.5 1:1 3:1 | 2:1 1:3 |","lead":"bow","answer":"pluck","tempo":1.014,"tr":-1,"temper":"statesman","attempt":1},
  "裴潜": {"family":"hua","motif":"1':1 6:1 3':1 5:1 | 2:1 6:3 |","lead":"bow","answer":"pluck","tempo":0.996,"tr":-1,"temper":"statesman","attempt":1},
  "杜袭": {"family":"hua","motif":"6:2 2':1 3':1 | 5:1 3:1 1:1 6:1 |","lead":"bow","answer":"pluck","tempo":1.007,"tr":-2,"temper":"statesman","attempt":0},
  "李通": {"family":"hua","motif":"5,:0.5> 5,:0.5 5,:1 5,:1.5 2:0.5 | 5,:1.5 5,:0.5 5:2 |","lead":"reed","answer":"pluck","tempo":1.026,"tr":-1,"temper":"martial","attempt":1},
  "严象": {"family":"hua","motif":"2':2 3':1 2':1 | 5:1 6:1 5:1 6:1 |","lead":"bow","answer":"pluck","tempo":1.015,"tr":0,"temper":"statesman","attempt":1},
  "田畴": {"family":"hua","motif":"1':1 6:1 2':1 6:0.5 3:0.5 | 5:0.5 3:0.5 2:1 6:2~ |","lead":"pluck4","answer":"flute","tempo":0.972,"tr":0,"temper":"scholar","attempt":0},
  "鲜于辅": {"family":"hua","motif":"6:0.75> 2':0.25 1':1 5:2 | 2':1.5 1':0.5 6:2 |","lead":"brass1","answer":"pluck","tempo":1.045,"tr":-2,"temper":"martial","attempt":0},
  "崔琰": {"family":"hua","motif":"1':1 6:1 5:2 | 1:1 6,:1 5:2 |","lead":"bow","answer":"pluck","tempo":1.006,"tr":-1,"temper":"statesman","attempt":0},
  "王粲": {"family":"hua","motif":"6:1 5:1 2:1 3:0.5 5:0.5 | 3:1 2:1 6:2~ |","lead":"pluck4","answer":"flute","tempo":0.941,"tr":-1,"temper":"scholar","attempt":5},
  "陈琳": {"family":"hua","motif":"1':2~ 2':1 6:1 | 1':1 2':1 5:2 |","lead":"flute","answer":"pluck","tempo":0.946,"tr":2,"temper":"scholar","attempt":1},
  "阮瑀": {"family":"hua","motif":"5:1 3:1 5:1 3:0.5 5:0.5 | 1:0.5 6,:0.5 5,:1 5:2~ |","lead":"pluck4","answer":"flute","tempo":0.951,"tr":1,"temper":"scholar","attempt":7},
  "刘桢": {"family":"hua","motif":"1:1 6,:1 1:1 2:0.5 1:0.5 | 5:0.5 3:0.5 5:1 1:2~ |","lead":"flute2","answer":"pluck","tempo":0.946,"tr":1,"temper":"scholar","attempt":1},
  "杨修": {"family":"hua","motif":"5:1 3:1 2:1 1:0.5 2:0.5 | 6,:1 1:1 5:2~ |","lead":"flute2","answer":"pluck","tempo":0.943,"tr":1,"temper":"scholar","attempt":3},
  "祢衡": {"family":"hua","motif":"6:1.5 1':0.5 3':1 1':1 | 2':2~ 6:2 |","lead":"flute2","answer":"pluck","tempo":0.94,"tr":0,"temper":"scholar","attempt":4},
  "桓阶": {"family":"hua","motif":"2:1 3:0.5 5:0.5 6:2~ | 1':0.5 6:0.5 5:1 1:2 |","lead":"flute","answer":"pluck","tempo":0.971,"tr":-2,"temper":"scholar","attempt":0},
  "郭淮": {"family":"hua","motif":"2':1 3':0.5 2':0.5 3':2~ | 5:1 6:1 6:2 |","lead":"flute","answer":"pluck","tempo":0.971,"tr":-1,"temper":"scholar","attempt":3},
  "郝昭": {"family":"hua","motif":"6:1 1':0.5 2':0.5 1':2~ | 6:0.5 1':0.5 2':1 6:2 |","lead":"pluck4","answer":"flute","tempo":0.941,"tr":0,"temper":"scholar","attempt":0},
  "王双": {"family":"hua","motif":"2':0.75> 6:0.25 1':1 6:2 | 2:1 6,:1 6:2 |","lead":"brass1","answer":"pluck","tempo":1.048,"tr":-2,"temper":"martial","attempt":2},
  "费曜": {"family":"hua","motif":"2':1> 3':1 1':0.5 5:0.5 6:1 | 3:1.5 2:0.5 6:2 |","lead":"bow","answer":"pluck","tempo":1.055,"tr":1,"temper":"martial","attempt":0},
  "孙礼": {"family":"hua","motif":"3:1> 6,:1 1:0.5 6,:0.5 3:1 | 6:1 3:1 1:2 |","lead":"reed","answer":"pluck","tempo":1.045,"tr":2,"temper":"martial","attempt":0},
  "田豫": {"family":"hua","motif":"1':1.5 2':0.5 5:1 3:1 | 6:0.5 2:0.5 1:1 5:2~ |","lead":"flute2","answer":"pluck","tempo":0.952,"tr":1,"temper":"scholar","attempt":4},
  "牵招": {"family":"hua","motif":"1':1 2':1 1':1 5:0.5 6:0.5 | 5:1 5:3~ |","lead":"pluck4","answer":"flute","tempo":0.961,"tr":-2,"temper":"scholar","attempt":4},
  "苏则": {"family":"hua","motif":"1:1.5 2:0.5 3:1 1':1 | 2':1 3':1 1':2 |","lead":"flute","answer":"pluck","tempo":0.999,"tr":-1,"temper":"statesman","attempt":0},
  "辛毗": {"family":"hua","motif":"2:2~ 3:1 5:1 | 3:0.5 5:0.5 3:1 1:2 |","lead":"pluck4","answer":"flute","tempo":0.947,"tr":2,"temper":"scholar","attempt":1},
  "高堂隆": {"family":"hua","motif":"2':1.5 1':0.5 5:1 3:1 | 6:1 5:1 1:1 6:1 |","lead":"pluck","answer":"flute","tempo":1.004,"tr":1,"temper":"statesman","attempt":1},
  "高柔": {"family":"hua","motif":"2:2 1:1 2:1 | 3:1 1:3 |","lead":"pluck","answer":"flute","tempo":1.019,"tr":-2,"temper":"statesman","attempt":1},
  "司马朗": {"family":"hua","motif":"1':1.5 3':0.5 5:1 3:1 | 2:1 5:3 |","lead":"flute","answer":"pluck","tempo":1.02,"tr":-2,"temper":"statesman","attempt":0},
  "孙资": {"family":"hua","motif":"2':1.5 3':0.5 5:1 6:1 | 2':1 1':1 6:2~ |","lead":"flute2","answer":"pluck","tempo":0.948,"tr":1,"temper":"scholar","attempt":1},
  "马钧": {"family":"hua","motif":"1':1 2':1 3':1 6:0.5 5:0.5 | 3:2~ 5:2 |","lead":"flute2","answer":"pluck","tempo":0.951,"tr":0,"temper":"scholar","attempt":0},
  "张机": {"family":"hua","motif":"1':1 3':1 6:1 1':0.5 6:0.5 | 5:0.5 3:0.5 2:1 5:2~ |","lead":"pluck4","answer":"flute","tempo":0.953,"tr":2,"temper":"scholar","attempt":5},
  "王叔和": {"family":"hua","motif":"1':1 2':1 3':1 5:0.5 3:0.5 | 5:1 1:1 5:2~ |","lead":"flute","answer":"pluck","tempo":0.967,"tr":0,"temper":"scholar","attempt":0},
  "管辂": {"family":"hua","motif":"1':1.5 6:0.5 5:1 2:1 | 3:0.5 1:0.5 6,:1 6:2~ |","lead":"flute","answer":"pluck","tempo":0.968,"tr":-2,"temper":"scholar","attempt":1},
  "杜夔": {"family":"hua","motif":"1:1.5 2:0.5 1:1 2:1 | 5,:2~ 1:2 |","lead":"flute","answer":"pluck","tempo":0.962,"tr":1,"temper":"scholar","attempt":0},
  "刘劭": {"family":"hua","motif":"5:2~ 2':1 3':1 | 1':0.5 2':0.5 3':1 5:2 |","lead":"flute","answer":"pluck","tempo":0.978,"tr":-2,"temper":"scholar","attempt":2},
  "杨阜": {"family":"hua","motif":"2':1 1':0.5 6:0.5 1':2~ | 2':2 6:2 |","lead":"pluck4","answer":"flute","tempo":0.964,"tr":1,"temper":"scholar","attempt":0},
  "赵昂": {"family":"hua","motif":"3:1 5:0.5 3:0.5 2:2~ | 3:1 2:1 1:2 |","lead":"pluck4","answer":"flute","tempo":0.966,"tr":1,"temper":"scholar","attempt":1},
  "王异": {"family":"hua","motif":"1':1.5 3:0.5^ 5:1 3:1 | 5:1 5:3~ |","lead":"flute2","answer":"pluck","tempo":0.955,"tr":-2,"temper":"scholar","attempt":6},
  "庞淯": {"family":"hua","motif":"5:1.5 6:0.5 1':1 2':1 | 6:1 5:3 |","lead":"flute","answer":"pluck","tempo":0.981,"tr":1,"temper":"statesman","attempt":0},
  "庞娥亲": {"family":"hua","motif":"2':1> 3':0.5 5:0.5 1':1 3:1 | 6:1 6:3 |","lead":"bow","answer":"pluck","tempo":1.026,"tr":1,"temper":"martial","attempt":0},
  "姜叙": {"family":"hua","motif":"5,:1> 6,:1 5,:0.5 2:0.5 6:1 | 2:1 5:3 |","lead":"bow","answer":"pluck","tempo":1.035,"tr":-2,"temper":"martial","attempt":0},
  "韦康": {"family":"hua","motif":"1':2 3:1 5:1 | 6:1 1':1 2':1 6:1 |","lead":"pluck","answer":"flute","tempo":1.007,"tr":2,"temper":"statesman","attempt":0},
  "王凌": {"family":"hua","motif":"5:2~ 6:1 1':1 | 2':0.5 3':0.5 1':1 5:2 |","lead":"flute","answer":"pluck","tempo":0.946,"tr":0,"temper":"scholar","attempt":0},
  "毌丘俭": {"family":"hua","motif":"2:1.5 3:0.5 1':1 6:1 | 3:2~ 1:2 |","lead":"pluck4","answer":"flute","tempo":0.956,"tr":1,"temper":"scholar","attempt":3},
  "诸葛诞": {"family":"hua","motif":"3:1.5 1':0.5 2':1 1':1 | 3':1 6:1 1:2~ |","lead":"flute2","answer":"pluck","tempo":0.967,"tr":0,"temper":"scholar","attempt":3},
  "文钦": {"family":"hua","motif":"3:0.75> 5:0.25 2':1 1':2 | 3':1 3':1 1':2 |","lead":"bow","answer":"pluck","tempo":1.03,"tr":2,"temper":"martial","attempt":0},
  "文鸯": {"family":"hua","motif":"3:1> 5:0.5 3:0.5 5:1 1':1 | 6:0.5 3:0.5 2:1 1:2 |","lead":"brass1","answer":"pluck","tempo":1.033,"tr":1,"temper":"martial","attempt":2},
  "令狐愚": {"family":"hua","motif":"5:1 2:0.5 6,:0.5 5,:2 | 5,:1 5:3~ |","lead":"pluck4","answer":"flute","tempo":0.956,"tr":1,"temper":"scholar","attempt":0},
  "司马师": {"family":"hua","motif":"1':2~ 6:1 5:1 | 3:0.5 2:0.5 3:1 5:2 |","lead":"flute","answer":"pluck","tempo":0.976,"tr":-1,"temper":"scholar","attempt":1},
  "司马昭": {"family":"hua","motif":"2':1 3':1 6:1 1':0.5 6:0.5 | 5:1 6:3~ |","lead":"flute","answer":"pluck","tempo":0.967,"tr":-2,"temper":"scholar","attempt":2},
  "司马孚": {"family":"hua","motif":"2:1.5 3:0.5 2:1 1:1 | 5:1 3:1 1:2 |","lead":"bow","answer":"pluck","tempo":0.992,"tr":2,"temper":"statesman","attempt":1},
  "司马望": {"family":"hua","motif":"1':1 3':1 2':1 6:0.5 1':0.5 | 6:1 1':1 6:2~ |","lead":"flute2","answer":"pluck","tempo":0.966,"tr":1,"temper":"scholar","attempt":0},
  "司马伷": {"family":"hua","motif":"1:2 3:1 2:1 | 6:1 5:1 1:2 |","lead":"flute","answer":"pluck","tempo":1.007,"tr":2,"temper":"statesman","attempt":3},
  "司马炎": {"family":"hua","motif":"1':1 6:1 1':2 | 6:1 2':1 6:2 |","lead":"pluck","answer":"flute","tempo":0.986,"tr":0,"temper":"statesman","attempt":7},
  "张春华": {"family":"hua","motif":"6:1.5 3:0.5^ 6:1 5:1 | 6:0.5 1':0.5 6:1 6:2~ |","lead":"flute2","answer":"pluck","tempo":0.975,"tr":1,"temper":"scholar","attempt":5},
  "王元姬": {"family":"hua","motif":"6:1 5:1^ 6:1 1':0.5 2':0.5 | 5:1 5:3~ |","lead":"flute2","answer":"pluck","tempo":0.97,"tr":-1,"temper":"scholar","attempt":1},
  "辛宪英": {"family":"hua","motif":"1':1.5 3':0.5^ 5:1 1':1 | 2':1 1':1 6:2~ |","lead":"pluck4","answer":"flute","tempo":0.979,"tr":-1,"temper":"scholar","attempt":1},
  "陈泰": {"family":"hua","motif":"3:1 5:0.5 3:0.5 2:2~ | 3:2 1':2 |","lead":"flute2","answer":"pluck","tempo":0.967,"tr":2,"temper":"scholar","attempt":1},
  "王昶": {"family":"hua","motif":"2':1 3':1 6:1 1':0.5 2':0.5 | 3':1 6:1 6:2~ |","lead":"flute2","answer":"pluck","tempo":0.945,"tr":0,"temper":"scholar","attempt":2},
  "王基": {"family":"hua","motif":"1:2~ 6,:1 1:1 | 3:1 5:1 1':2 |","lead":"pluck4","answer":"flute","tempo":0.976,"tr":0,"temper":"scholar","attempt":1},
  "胡质": {"family":"hua","motif":"6:1 3':1 1':2 | 6:1 5:3 |","lead":"flute","answer":"pluck","tempo":1.006,"tr":1,"temper":"statesman","attempt":0},
  "徐邈": {"family":"hua","motif":"5:1.5 6:0.5 5:1 1:1 | 3:1 5:3 |","lead":"pluck","answer":"flute","tempo":0.982,"tr":-1,"temper":"statesman","attempt":1},
  "州泰": {"family":"hua","motif":"6:2~ 5:1 3:1 | 5:0.5 6:0.5 1':1 5:2 |","lead":"pluck4","answer":"flute","tempo":0.941,"tr":-1,"temper":"scholar","attempt":4},
  "石苞": {"family":"hua","motif":"1':2 5:1 1:1 | 6,:1 1:1 2:1 5:1 |","lead":"flute","answer":"pluck","tempo":1.015,"tr":-1,"temper":"statesman","attempt":0},
  "陈骞": {"family":"hua","motif":"2':1 3':0.5 5:0.5 6:2~ | 1':0.5 3:0.5 1':1 6:2 |","lead":"pluck4","answer":"flute","tempo":0.961,"tr":0,"temper":"scholar","attempt":1},
  "胡奋": {"family":"hua","motif":"6:1> 3':0.5 5:0.5 2':1 1':1 | 6:1 6:3 |","lead":"reed","answer":"pluck","tempo":1.036,"tr":-1,"temper":"martial","attempt":0},
  "胡烈": {"family":"hua","motif":"1:1.5> 5:0.5 3:1 1':1 | 2':1.5 1':0.5 1':2 |","lead":"brass1","answer":"pluck","tempo":1.031,"tr":-2,"temper":"martial","attempt":0},
  "王濬": {"family":"hua","motif":"6:2~ 1':1 2':1 | 6:1 1':1 5:2 |","lead":"flute","answer":"pluck","tempo":0.947,"tr":2,"temper":"scholar","attempt":0},
  "王浑": {"family":"hua","motif":"3:1.5 2:0.5 5,:1 2:1 | 6,:2 1:2 |","lead":"bow","answer":"pluck","tempo":0.99,"tr":2,"temper":"statesman","attempt":1},
  "羊祜": {"family":"hua","motif":"1':1 3:1 5:1 2:1 | 3:1 5:1 5:2 |","lead":"bow","answer":"pluck","tempo":0.987,"tr":0,"temper":"statesman","attempt":0},
  "杜预": {"family":"hua","motif":"6:1 1':0.5 2':0.5 6:2~ | 5:2 5:2 |","lead":"flute","answer":"pluck","tempo":0.966,"tr":-2,"temper":"scholar","attempt":1},
  "贾充": {"family":"hua","motif":"6:1 1':1 3':2 | 6:1 2:1 5:2 |","lead":"bow","answer":"pluck","tempo":1.013,"tr":1,"temper":"statesman","attempt":1},
  "裴秀": {"family":"hua","motif":"1':1 6:1 1':1 2':0.5 3':0.5 | 2':2~ 6:2 |","lead":"flute","answer":"pluck","tempo":0.972,"tr":2,"temper":"scholar","attempt":0},
  "荀勖": {"family":"hua","motif":"1:1 6,:1 3:1 5:0.5 6:0.5 | 5:1 1':3~ |","lead":"flute","answer":"pluck","tempo":0.978,"tr":-2,"temper":"scholar","attempt":1},
  "卫瓘": {"family":"hua","motif":"1':1 6:1 5:1 3:0.5 6,:0.5 | 1:0.5 3:0.5 2:1 5:2~ |","lead":"flute2","answer":"pluck","tempo":0.943,"tr":-1,"temper":"scholar","attempt":3},
  "张华": {"family":"hua","motif":"2':2~ 6:1 1':1 | 2':0.5 1':0.5 6:1 6:2 |","lead":"pluck4","answer":"flute","tempo":0.945,"tr":1,"temper":"scholar","attempt":0},
  "马隆": {"family":"hua","motif":"1':1 2':0.5 1':0.5 5:2 | 3:1 6:3~ |","lead":"flute2","answer":"pluck","tempo":0.978,"tr":-1,"temper":"scholar","attempt":1},
  "师纂": {"family":"hua","motif":"1:0.75> 2:0.25 3:1 5:2 | 1:1 1:3 |","lead":"reed","answer":"pluck","tempo":1.036,"tr":-1,"temper":"martial","attempt":0},
  "庞会": {"family":"hua","motif":"1:1> 2:1 6:0.5 1':0.5 6:1 | 3':1.5 3':0.5 1':2 |","lead":"reed","answer":"pluck","tempo":1.036,"tr":2,"temper":"martial","attempt":0},
  "牵弘": {"family":"hua","motif":"2':0.5> 5:0.5 6:1 1':1.5 5:0.5 | 3:1 6:3 |","lead":"reed","answer":"pluck","tempo":1.036,"tr":-2,"temper":"martial","attempt":0},
  "钟会": {"family":"hua","motif":"2':1 3':0.5 5:0.5 3:2~ | 2:1 1:1 6:2 |","lead":"flute","answer":"pluck","tempo":0.961,"tr":0,"temper":"scholar","attempt":0},
  "钟毓": {"family":"hua","motif":"2:1 5,:1 6,:1 3:1 | 5:1 3:1 1:2 |","lead":"pluck","answer":"flute","tempo":1.01,"tr":2,"temper":"statesman","attempt":3},
  "傅嘏": {"family":"hua","motif":"2:1 1:1 3:1 2:0.5 3:0.5 | 2:0.5 1:0.5 6,:1 1:2~ |","lead":"flute2","answer":"pluck","tempo":0.971,"tr":1,"temper":"scholar","attempt":3},
  "卢毓": {"family":"hua","motif":"3:1.5 2:0.5 3:1 5:1 | 3:1 1':1 1':2 |","lead":"pluck","answer":"flute","tempo":1.004,"tr":-1,"temper":"statesman","attempt":0},
  "何晏": {"family":"hua","motif":"3:1 6,:0.5 1:0.5 6,:2 | 5,:1 1:3~ |","lead":"flute2","answer":"pluck","tempo":0.974,"tr":0,"temper":"scholar","attempt":1},
  "桓范": {"family":"hua","motif":"3:2~ 5:1 2':1 | 3':2 1':2 |","lead":"flute2","answer":"pluck","tempo":0.95,"tr":0,"temper":"scholar","attempt":0},
  "阮籍": {"family":"hua","motif":"3:1 5:0.5 2':0.5 3':2~ | 3':0.5 3':0.5 3':1 1':2 |","lead":"pluck4","answer":"flute","tempo":0.94,"tr":-2,"temper":"scholar","attempt":0},
  "嵇康": {"family":"hua","motif":"6:1 1':1 3':1 5:0.5 3:0.5 | 2:0.5 3:0.5 1:1 6:2~ |","lead":"flute2","answer":"pluck","tempo":0.959,"tr":1,"temper":"scholar","attempt":0},
  "山涛": {"family":"hua","motif":"1':1.5 5:0.5 3:1 1':1 | 5:1 5:3 |","lead":"pluck","answer":"flute","tempo":1.013,"tr":1,"temper":"statesman","attempt":0},
  "刘徽": {"family":"hua","motif":"2':1 3':0.5 1':0.5 6:2~ | 5:2 6:2 |","lead":"flute2","answer":"pluck","tempo":0.977,"tr":-1,"temper":"scholar","attempt":2},
  "皇甫谧": {"family":"hua","motif":"3:2 1':1 3':1 | 3':1 1':3~ |","lead":"flute","answer":"pluck","tempo":0.942,"tr":1,"temper":"scholar","attempt":1},
  "诸葛绪": {"family":"hua","motif":"6:1> 1':1 3':0.5 1':0.5 3:1 | 1':1.5 6:0.5 6:2 |","lead":"bow","answer":"pluck","tempo":1.043,"tr":0,"temper":"martial","attempt":1},
  "王颀": {"family":"hua","motif":"3:0.5> 1':0.5 5:1 1':1.5 2':0.5 | 3':1 3':1 1':2 |","lead":"brass1","answer":"pluck","tempo":1.041,"tr":2,"temper":"martial","attempt":0},
  "张政": {"family":"hua","motif":"6:1 1':1 2':1 3':1 | 5:1 6:1 1':1 6:1 |","lead":"bow","answer":"pluck","tempo":1.018,"tr":1,"temper":"statesman","attempt":0},
  "许仪": {"family":"hua","motif":"1':1> 3':0.5 1':0.5 3:1 6:1 | 2':1 3':1 5:2 |","lead":"bow","answer":"pluck","tempo":1.021,"tr":-2,"temper":"martial","attempt":1},
  "张虎": {"family":"hua","motif":"5,:1> 6,:1 1:0.5 6,:0.5 2:1 | 5:1 6:1 5:2 |","lead":"brass1","answer":"pluck","tempo":1.037,"tr":-2,"temper":"martial","attempt":0},
  "乐綝": {"family":"hua","motif":"3:1.5> 6,:0.5 2:1 1:1 | 2:1.5 5,:0.5 1:2 |","lead":"reed","answer":"pluck","tempo":1.059,"tr":-2,"temper":"martial","attempt":1},
  "司马骏": {"family":"hua","motif":"1:1 2:1 3:1 5:1 | 6:1 1':1 1':2 |","lead":"flute","answer":"pluck","tempo":1.005,"tr":1,"temper":"statesman","attempt":1},
  "唐彬": {"family":"hua","motif":"6,:0.5> 6,:0.5 1:1 6,:1.5 3:0.5 | 2:1.5 6,:0.5 6:2 |","lead":"brass1","answer":"pluck","tempo":1.053,"tr":-2,"temper":"martial","attempt":0},
  "王祥": {"family":"hua","motif":"5:2 6:1 2:1 | 5:1 2':1 1':1 5:1 |","lead":"bow","answer":"pluck","tempo":1,"tr":0,"temper":"statesman","attempt":3},
  "蒋班": {"family":"hua","motif":"1':1 5:0.5 6:0.5 2:2~ | 3:1 2:1 6:2 |","lead":"flute","answer":"pluck","tempo":0.979,"tr":0,"temper":"scholar","attempt":0},
  "袁涣": {"family":"hua","motif":"1':2 6:1 1':1 | 3':1 6:1 5:1 5:1 |","lead":"bow","answer":"pluck","tempo":1.017,"tr":1,"temper":"statesman","attempt":0},
  "牛金": {"family":"hua","motif":"6,:0.5> 1:0.5 2:1 3:1.5 5:0.5 | 1:1 3:1 6:2 |","lead":"bow","answer":"pluck","tempo":1.056,"tr":1,"temper":"martial","attempt":2},
  "刘禅": {"family":"hua","motif":"1':1 6:1 3':2 | 5:1 6:1 6:2 |","lead":"pluck","answer":"flute","tempo":0.999,"tr":2,"temper":"statesman","attempt":0},
  "刘封": {"family":"hua","motif":"2':1> 6:1 5:0.5 3:0.5 5:1 | 6:1 3:1 6:2 |","lead":"bow","answer":"pluck","tempo":1.06,"tr":-2,"temper":"martial","attempt":0},
  "刘谌": {"family":"hua","motif":"1:1 6,:1 3:2 | 1':1 1':3 |","lead":"bow","answer":"pluck","tempo":0.99,"tr":0,"temper":"statesman","attempt":1},
  "诸葛瞻": {"family":"hua","motif":"1:1.5 6,:0.5 1:1 6,:1 | 2:2 1:2 |","lead":"pluck","answer":"flute","tempo":1.006,"tr":-2,"temper":"statesman","attempt":0},
  "诸葛尚": {"family":"hua","motif":"5,:0.5> 6,:0.5 1:1 2:1.5 1:0.5 | 3:0.5 1:0.5 5,:1 5:2 |","lead":"bow","answer":"pluck","tempo":1.038,"tr":2,"temper":"martial","attempt":0},
  "诸葛乔": {"family":"hua","motif":"6:1.5 1':0.5 2':1 5:1 | 3:1 6,:1 6,:1 6:1 |","lead":"bow","answer":"pluck","tempo":0.987,"tr":-2,"temper":"statesman","attempt":1},
  "黄夫人": {"family":"hua","motif":"1':1 6:1^ 1':1 3':0.5 2':0.5 | 1':1 5:3~ |","lead":"flute2","answer":"pluck","tempo":0.971,"tr":1,"temper":"scholar","attempt":0},
  "伊籍": {"family":"hua","motif":"2':1.5 3':0.5 1':1 5:1 | 3:2 6:2 |","lead":"pluck","answer":"flute","tempo":0.984,"tr":0,"temper":"statesman","attempt":1},
  "陈到": {"family":"hua","motif":"6,:0.75> 6,:0.25 2:1 5:2 | 6:1.5 1':0.5 6:2 |","lead":"brass1","answer":"pluck","tempo":1.042,"tr":-1,"temper":"martial","attempt":0},
  "廖化": {"family":"hua","motif":"3:1> 5:0.5 6:0.5 5:1 3:1 | 1:1.5 3:0.5 1:2 |","lead":"brass1","answer":"pluck","tempo":1.021,"tr":2,"temper":"martial","attempt":1},
  "向朗": {"family":"hua","motif":"6:1 1':1 3:1 5:1 | 6:1 6:3 |","lead":"flute","answer":"pluck","tempo":1.01,"tr":1,"temper":"statesman","attempt":0},
  "向宠": {"family":"hua","motif":"1':1 6:1 1':1 6:0.5 2:0.5 | 1:2~ 6:2 |","lead":"flute2","answer":"pluck","tempo":0.962,"tr":-1,"temper":"scholar","attempt":0},
  "费祎": {"family":"hua","motif":"1':1 6:1 2':1 3':1 | 5:1 6:3 |","lead":"pluck","answer":"flute","tempo":0.98,"tr":1,"temper":"statesman","attempt":0},
  "董允": {"family":"hua","motif":"2':1.5 6:0.5 1':1 2':1 | 3':1 1':1 6:2 |","lead":"flute","answer":"pluck","tempo":0.993,"tr":-1,"temper":"statesman","attempt":1},
  "董和": {"family":"hua","motif":"5:1 3:1 1':1 6:1 | 5:1 5:3 |","lead":"bow","answer":"pluck","tempo":0.986,"tr":1,"temper":"statesman","attempt":0},
  "李严": {"family":"hua","motif":"3:1.5 6,:0.5 5,:1 6,:1 | 5,:1 1:3~ |","lead":"flute","answer":"pluck","tempo":0.941,"tr":-2,"temper":"scholar","attempt":0},
  "杨仪": {"family":"hua","motif":"2':1.5 1':0.5 6:1 3:1 | 5:0.5 6:0.5 5:1 6:2~ |","lead":"pluck4","answer":"flute","tempo":0.956,"tr":1,"temper":"scholar","attempt":2},
  "邓芝": {"family":"hua","motif":"6:2 1':1 3:1 | 2:1 6,:1 6:2 |","lead":"flute","answer":"pluck","tempo":1.005,"tr":2,"temper":"statesman","attempt":0},
  "张翼": {"family":"hua","motif":"5:1.5> 1:0.5 5,:1 2:1 | 3:1.5 5:0.5 5:2 |","lead":"bow","answer":"pluck","tempo":1.055,"tr":0,"temper":"martial","attempt":0},
  "张嶷": {"family":"hua","motif":"1:0.75> 6,:0.25 2:1 5,:2 | 6,:0.5 1:0.5 3:1 1':2 |","lead":"reed","answer":"pluck","tempo":1.033,"tr":-2,"temper":"martial","attempt":0},
  "马忠": {"family":"hua","motif":"6:1.5 1':0.5 2':1 3':1 | 1':1 2':1 5:2 |","lead":"flute","answer":"pluck","tempo":0.982,"tr":1,"temper":"statesman","attempt":1},
  "李恢": {"family":"hua","motif":"5:1 1:0.5 2:0.5 1:2~ | 2:1 6:1 5:2 |","lead":"flute","answer":"pluck","tempo":0.941,"tr":1,"temper":"scholar","attempt":2},
  "吕凯": {"family":"hua","motif":"5:1 6:1 3':2 | 1':1 2':1 5:2 |","lead":"flute","answer":"pluck","tempo":0.994,"tr":2,"temper":"statesman","attempt":1},
  "张裔": {"family":"hua","motif":"5:1 6:1 3':2 | 5:1 6:1 3:1 5:1 |","lead":"bow","answer":"pluck","tempo":0.982,"tr":-1,"temper":"statesman","attempt":1},
  "吴班": {"family":"hua","motif":"1':1> 3:1 5:0.5 6:0.5 2':1 | 5:0.5 3:0.5 5:1 5:2 |","lead":"bow","answer":"pluck","tempo":1.027,"tr":-1,"temper":"martial","attempt":0},
  "冯习": {"family":"hua","motif":"1:1> 6,:1 5,:0.5 2:0.5 5:1 | 3:0.5 1:0.5 5,:1 1:2 |","lead":"brass1","answer":"pluck","tempo":1.039,"tr":1,"temper":"martial","attempt":0},
  "陈式": {"family":"hua","motif":"1:1> 6,:0.5 3:0.5 5:1 3:1 | 5:1.5 1':0.5 1:2 |","lead":"reed","answer":"pluck","tempo":1.036,"tr":0,"temper":"martial","attempt":0},
  "傅肜": {"family":"hua","motif":"1:1> 3:1 6:0.5 1':0.5 3':1 | 3':1.5 3':0.5 1':2 |","lead":"bow","answer":"pluck","tempo":1.056,"tr":1,"temper":"martial","attempt":1},
  "傅佥": {"family":"hua","motif":"5:1.5> 1':0.5 5:1 2':1 | 3':0.5 2':0.5 1':1 5:2 |","lead":"reed","answer":"pluck","tempo":1.037,"tr":1,"temper":"martial","attempt":1},
  "关兴": {"family":"hua","motif":"6:1.5> 1':0.5 6:1 1':1 | 3':1.5 2':0.5 6:2 |","lead":"brass1","answer":"pluck","tempo":1.046,"tr":0,"temper":"martial","attempt":1},
  "张苞": {"family":"hua","motif":"1:0.75> 5,:0.25 1:1 3:2 | 2:0.5 3:0.5 6,:1 1:2 |","lead":"brass1","answer":"pluck","tempo":1.055,"tr":1,"temper":"martial","attempt":0},
  "赵统": {"family":"hua","motif":"5,:0.75> 1:0.25 6,:1 5,:2 | 2:1 5,:1 5:2 |","lead":"brass1","answer":"pluck","tempo":1.055,"tr":2,"temper":"martial","attempt":0},
  "赵广": {"family":"hua","motif":"6,:1> 6,:1 1:0.5 6,:0.5 1:1 | 6,:1.5 6,:0.5 6:2 |","lead":"reed","answer":"pluck","tempo":1.052,"tr":0,"temper":"martial","attempt":0},
  "句扶": {"family":"hua","motif":"1:1.5> 6,:0.5 1:1 3:1 | 5:0.5 6:0.5 5:1 1:2 |","lead":"reed","answer":"pluck","tempo":1.05,"tr":-1,"temper":"martial","attempt":1},
  "宗预": {"family":"hua","motif":"6:1 5:1 6:1 3':1 | 2':1 1':1 6:2 |","lead":"pluck","answer":"flute","tempo":0.994,"tr":2,"temper":"statesman","attempt":0},
  "秦宓": {"family":"hua","motif":"6:1 5:1 1':1 6:0.5 3':0.5 | 5:0.5 3:0.5 1':1 6:2~ |","lead":"pluck4","answer":"flute","tempo":0.965,"tr":-1,"temper":"scholar","attempt":7},
  "谯周": {"family":"hua","motif":"1:1 2:1 3:1 5:0.5 6:0.5 | 1':0.5 6:0.5 5:1 1:2~ |","lead":"flute2","answer":"pluck","tempo":0.959,"tr":-1,"temper":"scholar","attempt":1},
  "郤正": {"family":"hua","motif":"5:2~ 1:1 6,:1 | 5,:0.5 6,:0.5 1:1 5:2 |","lead":"flute","answer":"pluck","tempo":0.967,"tr":2,"temper":"scholar","attempt":6},
  "陈震": {"family":"hua","motif":"6:2 2':1 3':1 | 6:1 3':1 6:2 |","lead":"pluck","answer":"flute","tempo":0.99,"tr":0,"temper":"statesman","attempt":0},
  "陈祗": {"family":"hua","motif":"1:1 2:1 3:2 | 5:1 3:1 1':2 |","lead":"pluck","answer":"flute","tempo":0.988,"tr":2,"temper":"statesman","attempt":2},
  "黄皓": {"family":"hua","motif":"3:2 1':1 6:1 | 2:1 1:3~ |","lead":"pluck4","answer":"flute","tempo":0.966,"tr":1,"temper":"scholar","attempt":0},
  "霍弋": {"family":"hua","motif":"1':1 6:1 5:1 6:0.5 1':0.5 | 6:2~ 6:2 |","lead":"pluck4","answer":"flute","tempo":0.943,"tr":2,"temper":"scholar","attempt":1},
  "罗宪": {"family":"hua","motif":"3:1.5 5:0.5 6:1 3':1 | 3':0.5 2':0.5 1':1 1':2~ |","lead":"pluck4","answer":"flute","tempo":0.95,"tr":0,"temper":"scholar","attempt":7},
  "柳隐": {"family":"hua","motif":"1:1.5> 6,:0.5 2:1 6:1 | 2':0.5 3':0.5 1':1 1':2 |","lead":"reed","answer":"pluck","tempo":1.038,"tr":2,"temper":"martial","attempt":0},
  "胡济": {"family":"hua","motif":"6:2 1':1 6:1 | 1':1 5:3 |","lead":"pluck","answer":"flute","tempo":0.995,"tr":-1,"temper":"statesman","attempt":5},
  "蒋斌": {"family":"hua","motif":"5:0.75> 3:0.25 5:1 6:2 | 3':0.5 2':0.5 1':1 5:2 |","lead":"bow","answer":"pluck","tempo":1.038,"tr":-1,"temper":"martial","attempt":1},
  "蒋舒": {"family":"hua","motif":"6:0.75> 5:0.25 3:1 5:2 | 3:1 6:3 |","lead":"bow","answer":"pluck","tempo":1.034,"tr":-2,"temper":"martial","attempt":0},
  "董厥": {"family":"hua","motif":"1':1 6:1 5:2 | 3:1 5:1 3:1 6:1 |","lead":"bow","answer":"pluck","tempo":1.002,"tr":0,"temper":"statesman","attempt":1},
  "黄崇": {"family":"hua","motif":"6:1 1':0.5 6:0.5 3:2 | 5:1 5:3~ |","lead":"flute2","answer":"pluck","tempo":0.949,"tr":2,"temper":"scholar","attempt":0},
  "高翔": {"family":"hua","motif":"1:0.5> 3:0.5 2:1 5:1.5 6:0.5 | 5:1 3:1 1:2 |","lead":"bow","answer":"pluck","tempo":1.039,"tr":2,"temper":"martial","attempt":0},
  "王连": {"family":"hua","motif":"6:2 1':1 5:1 | 2':1 6:1 5:1 5:1 |","lead":"pluck","answer":"flute","tempo":1.012,"tr":0,"temper":"statesman","attempt":1},
  "杨洪": {"family":"hua","motif":"1:2 5,:1 6,:1 | 1:1 2:1 3:1 1:1 |","lead":"bow","answer":"pluck","tempo":1.018,"tr":1,"temper":"statesman","attempt":0},
  "彭羕": {"family":"hua","motif":"6:1.5 3':0.5 2':1 3':1 | 5:1 6:3~ |","lead":"flute","answer":"pluck","tempo":0.953,"tr":-2,"temper":"scholar","attempt":3},
  "费诗": {"family":"hua","motif":"1:1 6,:1 5,:1 6,:1 | 2:2 1:2 |","lead":"flute","answer":"pluck","tempo":0.994,"tr":0,"temper":"statesman","attempt":0},
  "郭攸之": {"family":"hua","motif":"2':2 1':1 3:1 | 2:1 3:1 5:1 6:1 |","lead":"flute","answer":"pluck","tempo":1.017,"tr":2,"temper":"statesman","attempt":0},
  "蒲元": {"family":"hua","motif":"3:1 5:1 3:1 2:0.5 5,:0.5 | 3:2~ 1:2 |","lead":"pluck4","answer":"flute","tempo":0.974,"tr":2,"temper":"scholar","attempt":0},
  "陈寿": {"family":"hua","motif":"2':1 3':1 1':1 2':0.5 5:0.5 | 3:2~ 6:2 |","lead":"flute","answer":"pluck","tempo":0.97,"tr":1,"temper":"scholar","attempt":3},
  "李密": {"family":"hua","motif":"2:2 5:1 6:1 | 1':1 1':3~ |","lead":"pluck4","answer":"flute","tempo":0.974,"tr":-2,"temper":"scholar","attempt":3},
  "孟琰": {"family":"hua","motif":"2':0.5> 6:0.5 1':1 2':1.5 6:0.5 | 2':0.5 5:0.5 3:1 6:2 |","lead":"bow","answer":"pluck","tempo":1.048,"tr":1,"temper":"martial","attempt":0},
  "爨习": {"family":"hua","motif":"6:1 3:1 6:1 5:1 | 2':2 5:2 |","lead":"bow","answer":"pluck","tempo":1.008,"tr":-2,"temper":"statesman","attempt":0},
  "雍闿": {"family":"hua","motif":"6:2~ 1':1 3:1 | 1':0.5 3':0.5 2':1 5:2 |","lead":"flute2","answer":"pluck","tempo":0.945,"tr":1,"temper":"scholar","attempt":0},
  "朱褒": {"family":"hua","motif":"1:1.5> 5:0.5 2:1 3:1 | 2:1 5,:1 1:2 |","lead":"bow","answer":"pluck","tempo":1.029,"tr":-2,"temper":"martial","attempt":0},
  "孙权": {"family":"hua","motif":"6:1 2':1 1':1 6:1 | 3':1 6:1 6:2 |","lead":"pluck","answer":"flute","tempo":1,"tr":1,"temper":"statesman","attempt":8},
  "孙翊": {"family":"hua","motif":"2':1> 3':0.5 5:0.5 2':1 6:1 | 1':1.5 6:0.5 6:2 |","lead":"brass1","answer":"pluck","tempo":1.034,"tr":0,"temper":"martial","attempt":0},
  "孙瑜": {"family":"hua","motif":"6,:1> 3:1 5:0.5 2:0.5 3:1 | 6,:0.5 1:0.5 6,:1 6:2 |","lead":"bow","answer":"pluck","tempo":1.045,"tr":2,"temper":"martial","attempt":0},
  "孙皎": {"family":"hua","motif":"1':1> 3':0.5 6:0.5 5:1 2':1 | 3':1 5:3 |","lead":"bow","answer":"pluck","tempo":1.057,"tr":1,"temper":"martial","attempt":1},
  "孙奂": {"family":"hua","motif":"6,:0.5> 2:0.5 5:1 6:1.5 1':0.5 | 3:1.5 1:0.5 6:2 |","lead":"brass1","answer":"pluck","tempo":1.057,"tr":1,"temper":"martial","attempt":0},
  "孙韶": {"family":"hua","motif":"3:1.5> 5:0.5 1':1 3':1 | 2':1 5:1 1:2 |","lead":"brass1","answer":"pluck","tempo":1.055,"tr":-2,"temper":"martial","attempt":0},
  "孙桓": {"family":"hua","motif":"3:1> 1:0.5 5:0.5 1:1 3:1 | 6:0.5 5:0.5 3:1 1:2 |","lead":"brass1","answer":"pluck","tempo":1.028,"tr":2,"temper":"martial","attempt":0},
  "孙登": {"family":"hua","motif":"6:1 2:1 5:1 3:1 | 5:1 6:1 5:2 |","lead":"bow","answer":"pluck","tempo":0.994,"tr":2,"temper":"statesman","attempt":0},
  "孙和": {"family":"hua","motif":"5:1.5 3:0.5 5:1 2':1 | 5:1 2:1 5:2 |","lead":"flute","answer":"pluck","tempo":0.98,"tr":2,"temper":"statesman","attempt":3},
  "孙亮": {"family":"hua","motif":"2:2~ 1:1 6,:1 | 5,:1 3:1 1:2 |","lead":"pluck4","answer":"flute","tempo":0.944,"tr":-2,"temper":"scholar","attempt":0},
  "孙休": {"family":"hua","motif":"6:2~ 5:1 1':1 | 2':0.5 3':0.5 2':1 5:2 |","lead":"pluck4","answer":"flute","tempo":0.952,"tr":-2,"temper":"scholar","attempt":5},
  "孙皓": {"family":"hua","motif":"2:1 1:1 2:1 3:0.5 5:0.5 | 6:0.5 5:0.5 6:1 1:2~ |","lead":"flute","answer":"pluck","tempo":0.958,"tr":1,"temper":"scholar","attempt":0},
  "孙峻": {"family":"hua","motif":"1:1> 2:0.5 1:0.5 6,:1 1:1 | 6,:1 1:1 1:2 |","lead":"reed","answer":"pluck","tempo":1.029,"tr":-2,"temper":"martial","attempt":0},
  "孙綝": {"family":"hua","motif":"1':1.5 5:0.5 3:1 1':1 | 6:1 1':1 5:2~ |","lead":"pluck4","answer":"flute","tempo":0.946,"tr":0,"temper":"scholar","attempt":0},
  "孙静": {"family":"hua","motif":"1':1 5:0.5 6:0.5 5:2~ | 6:2 6:2 |","lead":"pluck4","answer":"flute","tempo":0.966,"tr":1,"temper":"scholar","attempt":6},
  "孙贲": {"family":"hua","motif":"3:1.5> 1:0.5 3:1 5:1 | 3:0.5 2:0.5 6,:1 1:2 |","lead":"reed","answer":"pluck","tempo":1.048,"tr":-2,"temper":"martial","attempt":0},
  "吴景": {"family":"hua","motif":"3:1.5> 1:0.5 2:1 6:1 | 5:1 1:3 |","lead":"bow","answer":"pluck","tempo":1.032,"tr":-1,"temper":"martial","attempt":0},
  "吴夫人": {"family":"hua","motif":"1':1 6:0.5^ 1':0.5 2':2~ | 1':2 6:2 |","lead":"flute","answer":"pluck","tempo":0.97,"tr":1,"temper":"scholar","attempt":11},
  "孙夫人": {"family":"hua","motif":"3:1> 6,:0.5 3:0.5 1:1 3:1 | 1:1 6,:1 1:2 |","lead":"brass1","answer":"pluck","tempo":1.054,"tr":-2,"temper":"martial","attempt":0},
  "大乔": {"family":"hua","motif":"3:1 2:1^ 1:1 6,:0.5 1:0.5 | 6,:0.5 1:0.5 6,:1 1:2~ |","lead":"flute2","answer":"pluck","tempo":0.968,"tr":2,"temper":"scholar","attempt":0},
  "小乔": {"family":"hua","motif":"6:1 1':1^ 6:1 5:0.5 1:0.5 | 2:1 3:1 6:2~ |","lead":"pluck4","answer":"flute","tempo":0.971,"tr":0,"temper":"scholar","attempt":0},
  "步练师": {"family":"hua","motif":"3:2 6:1^ 1':1 | 6:2 1:2 |","lead":"flute","answer":"pluck","tempo":0.987,"tr":0,"temper":"statesman","attempt":2},
  "孙鲁班": {"family":"hua","motif":"1':1 2':0.5^ 3':0.5 5:2~ | 3:1 5:1 5:2 |","lead":"flute","answer":"pluck","tempo":0.945,"tr":-2,"temper":"scholar","attempt":3},
  "徐氏": {"family":"hua","motif":"3:1 5:1^ 3:1 5:0.5 3:0.5 | 1:0.5 6,:0.5 1:1 1:2~ |","lead":"flute2","answer":"pluck","tempo":0.946,"tr":2,"temper":"scholar","attempt":0},
  "张纮": {"family":"hua","motif":"6:1.5 5:0.5 3:1 5:1 | 1':1 5:3 |","lead":"bow","answer":"pluck","tempo":1.017,"tr":1,"temper":"statesman","attempt":3},
  "诸葛瑾": {"family":"hua","motif":"1':1 5:1 3:2 | 5:1 6:1 6:2 |","lead":"bow","answer":"pluck","tempo":0.999,"tr":2,"temper":"statesman","attempt":0},
  "诸葛恪": {"family":"hua","motif":"5:1.5 6:0.5 1':1 3':1 | 5:0.5 2':0.5 5:1 5:2~ |","lead":"pluck4","answer":"flute","tempo":0.969,"tr":2,"temper":"scholar","attempt":3},
  "顾雍": {"family":"hua","motif":"5:1 1:1 6,:2 | 2:1 3:1 1':1 5:1 |","lead":"flute","answer":"pluck","tempo":1.011,"tr":0,"temper":"statesman","attempt":3},
  "顾谭": {"family":"hua","motif":"2':1.5 5:0.5 6:1 2':1 | 6:1 1':1 2':1 6:1 |","lead":"pluck","answer":"flute","tempo":1.004,"tr":-1,"temper":"statesman","attempt":1},
  "阚泽": {"family":"hua","motif":"3:1 5:0.5 6:0.5 1':2~ | 3':1 2':1 1':2 |","lead":"pluck4","answer":"flute","tempo":0.976,"tr":0,"temper":"scholar","attempt":2},
  "张温": {"family":"hua","motif":"6:1 5:0.5 2':0.5 6:2~ | 5:0.5 3:0.5 5:1 5:2 |","lead":"flute","answer":"pluck","tempo":0.963,"tr":1,"temper":"scholar","attempt":0},
  "张承": {"family":"hua","motif":"1:2 3:1 5:1 | 6:1 2':1 1':1 1':1 |","lead":"bow","answer":"pluck","tempo":1.007,"tr":-2,"temper":"statesman","attempt":3},
  "董袭": {"family":"hua","motif":"5,:1> 5,:0.5 2:0.5 1:1 3:1 | 6,:1 5,:1 5:2 |","lead":"brass1","answer":"pluck","tempo":1.028,"tr":2,"temper":"martial","attempt":0},
  "陈武": {"family":"hua","motif":"5,:1.5> 5,:0.5 6,:1 1:1 | 6,:0.5 5,:0.5 5,:1 5:2 |","lead":"reed","answer":"pluck","tempo":1.03,"tr":1,"temper":"martial","attempt":0},
  "陈表": {"family":"hua","motif":"3:1 5:0.5 6:0.5 1':2~ | 3:0.5 5:0.5 3:1 1:2 |","lead":"pluck4","answer":"flute","tempo":0.943,"tr":-2,"temper":"scholar","attempt":0},
  "凌操": {"family":"hua","motif":"1:1.5> 2:0.5 6,:1 1:1 | 3:1 2:1 1':2 |","lead":"bow","answer":"pluck","tempo":1.025,"tr":-1,"temper":"martial","attempt":0},
  "贺齐": {"family":"hua","motif":"6:1.5> 5:0.5 6:1 2':1 | 6:1.5 2':0.5 6:2 |","lead":"bow","answer":"pluck","tempo":1.058,"tr":1,"temper":"martial","attempt":0},
  "吕范": {"family":"hua","motif":"2':1 1':1 3':1 5:1 | 6:1 6:3 |","lead":"pluck","answer":"flute","tempo":1.016,"tr":-1,"temper":"statesman","attempt":1},
  "全琮": {"family":"hua","motif":"1:1> 6,:1 3:0.5 6:0.5 1':1 | 2':1.5 1':0.5 1':2 |","lead":"brass1","answer":"pluck","tempo":1.047,"tr":2,"temper":"martial","attempt":1},
  "全怿": {"family":"hua","motif":"1:1> 2:0.5 3:0.5 5:1 1':1 | 2':1 6:1 1':2 |","lead":"brass1","answer":"pluck","tempo":1.037,"tr":0,"temper":"martial","attempt":0},
  "徐盛": {"family":"hua","motif":"1:0.75> 3:0.25 1':1 2':2 | 3':1 3':1 1':2 |","lead":"brass1","answer":"pluck","tempo":1.04,"tr":1,"temper":"martial","attempt":0},
  "潘璋": {"family":"hua","motif":"6:0.75> 2':0.25 5:1 2':2 | 3':0.5 5:0.5 1:1 6:2 |","lead":"brass1","answer":"pluck","tempo":1.047,"tr":2,"temper":"martial","attempt":0},
  "丁奉": {"family":"hua","motif":"5,:0.5> 5,:0.5 1:1 3:1.5 5:0.5 | 3:0.5 1':0.5 6:1 5:2 |","lead":"reed","answer":"pluck","tempo":1.059,"tr":-1,"temper":"martial","attempt":0},
  "朱然": {"family":"hua","motif":"6:1 3':1 5:1 3:0.5 2:0.5 | 1:0.5 6,:0.5 5,:1 5:2~ |","lead":"flute","answer":"pluck","tempo":0.977,"tr":2,"temper":"scholar","attempt":0},
  "朱桓": {"family":"hua","motif":"3:0.75> 2:0.25 5,:1 6,:2 | 2:0.5 1:0.5 5,:1 1:2 |","lead":"brass1","answer":"pluck","tempo":1.055,"tr":-2,"temper":"martial","attempt":0},
  "朱异": {"family":"hua","motif":"5:0.75> 3:0.25 2:1 5:2 | 1':0.5 3:0.5 2:1 5:2 |","lead":"brass1","answer":"pluck","tempo":1.045,"tr":-1,"temper":"martial","attempt":1},
  "朱绩": {"family":"hua","motif":"1:0.5> 6,:0.5 5,:1 2:1.5 1:0.5 | 2:1 5:1 1:2 |","lead":"brass1","answer":"pluck","tempo":1.051,"tr":1,"temper":"martial","attempt":0},
  "吕据": {"family":"hua","motif":"1:1> 3:1 5:0.5 1':0.5 3':1 | 6:1 1:3 |","lead":"bow","answer":"pluck","tempo":1.027,"tr":1,"temper":"martial","attempt":0},
  "骆统": {"family":"hua","motif":"6:1 1':1 3':1 5:1 | 2':1 1':1 6:1 6:1 |","lead":"bow","answer":"pluck","tempo":0.996,"tr":-2,"temper":"statesman","attempt":2},
  "朱据": {"family":"hua","motif":"2':2 3':1 1':1 | 2':1 3':1 2':1 6:1 |","lead":"flute","answer":"pluck","tempo":0.985,"tr":0,"temper":"statesman","attempt":0},
  "潘濬": {"family":"hua","motif":"3:1 1:1 5:1 6:1 | 5:2 1:2 |","lead":"flute","answer":"pluck","tempo":1.008,"tr":0,"temper":"statesman","attempt":2},
  "钟离牧": {"family":"hua","motif":"2':1 5:0.5 6:0.5 1':2 | 2':1 6:3~ |","lead":"pluck4","answer":"flute","tempo":0.979,"tr":-2,"temper":"scholar","attempt":1},
  "陆抗": {"family":"hua","motif":"6:1 5:1 2':1 5:0.5 1':0.5 | 6:1 5:1 6:2~ |","lead":"flute","answer":"pluck","tempo":0.95,"tr":-1,"temper":"scholar","attempt":7},
  "是仪": {"family":"hua","motif":"1:2 2:1 1:1 | 3:1 1':1 6:1 1:1 |","lead":"pluck","answer":"flute","tempo":1.019,"tr":-2,"temper":"statesman","attempt":3},
  "胡综": {"family":"hua","motif":"5:1 6:1 3':1 2':0.5 3':0.5 | 5:0.5 3:0.5 5:1 5:2~ |","lead":"flute2","answer":"pluck","tempo":0.969,"tr":-1,"temper":"scholar","attempt":0},
  "留赞": {"family":"hua","motif":"5:1.5> 1':0.5 3':1 5:1 | 1':1.5 5:0.5 5:2 |","lead":"brass1","answer":"pluck","tempo":1.044,"tr":-2,"temper":"martial","attempt":0},
  "唐咨": {"family":"hua","motif":"1':1.5> 2':0.5 3':1 5:1 | 2':1.5 1':0.5 5:2 |","lead":"reed","answer":"pluck","tempo":1.048,"tr":2,"temper":"martial","attempt":0},
  "卫温": {"family":"hua","motif":"2':0.75> 3':0.25 6:1 3':2 | 5:1 6:3 |","lead":"reed","answer":"pluck","tempo":1.026,"tr":0,"temper":"martial","attempt":0},
  "周鲂": {"family":"hua","motif":"1':2~ 3:1 2:1 | 6,:0.5 6,:0.5 3:1 6:2 |","lead":"flute","answer":"pluck","tempo":0.95,"tr":1,"temper":"scholar","attempt":2},
  "周处": {"family":"hua","motif":"5:1> 2':1 1':0.5 3':0.5 5:1 | 1':1.5 2':0.5 5:2 |","lead":"bow","answer":"pluck","tempo":1.039,"tr":0,"temper":"martial","attempt":0},
  "韦昭": {"family":"hua","motif":"1':1.5 2':0.5 6:1 5:1 | 6:2 6:2 |","lead":"pluck","answer":"flute","tempo":0.99,"tr":1,"temper":"statesman","attempt":9},
  "张悌": {"family":"hua","motif":"6:1 3':1 5:1 6:0.5 5:0.5 | 3:2~ 6:2 |","lead":"flute2","answer":"pluck","tempo":0.948,"tr":-1,"temper":"scholar","attempt":3},
  "步阐": {"family":"hua","motif":"3:0.5> 2:0.5 3:1 1:1.5 3:0.5 | 1':0.5 5:0.5 2':1 1':2 |","lead":"reed","answer":"pluck","tempo":1.022,"tr":1,"temper":"martial","attempt":0},
  "陶璜": {"family":"hua","motif":"6:1.5 1':0.5 6:1 3:1 | 2:2~ 5:2 |","lead":"pluck4","answer":"flute","tempo":0.955,"tr":-1,"temper":"scholar","attempt":3},
  "赵达": {"family":"hua","motif":"2:2 1:1 6,:1 | 5,:1 1:3~ |","lead":"flute2","answer":"pluck","tempo":0.958,"tr":2,"temper":"scholar","attempt":0},
  "葛玄": {"family":"hua","motif":"5:1 6:1 3':1 6:0.5 1':0.5 | 3':0.5 2':0.5 1':1 5:2~ |","lead":"flute","answer":"pluck","tempo":0.942,"tr":-1,"temper":"scholar","attempt":6},
  "祖郎": {"family":"hua","motif":"6,:0.5> 6,:0.5 6,:1 1:1.5 6,:0.5 | 6,:1.5 2:0.5 6:2 |","lead":"brass1","answer":"pluck","tempo":1.02,"tr":1,"temper":"martial","attempt":0},
  "费栈": {"family":"hua","motif":"6:0.75> 1':0.25 6:1 5:2 | 2':0.5 1':0.5 6:1 6:2 |","lead":"bow","answer":"pluck","tempo":1.026,"tr":1,"temper":"martial","attempt":0},
  "诸葛靓": {"family":"hua","motif":"5:0.75> 6:0.25 3:1 2:2 | 1:1 5,:1 5:2 |","lead":"reed","answer":"pluck","tempo":1.03,"tr":1,"temper":"martial","attempt":3},
  "濮阳兴": {"family":"hua","motif":"2:1 6:1 2':2 | 3':1 3':1 3':1 1':1 |","lead":"flute","answer":"pluck","tempo":0.99,"tr":-2,"temper":"statesman","attempt":0},
  "张布": {"family":"hua","motif":"2':0.75> 6:0.25 5:1 6:2 | 3:0.5 6,:0.5 6,:1 6:2 |","lead":"brass1","answer":"pluck","tempo":1.035,"tr":1,"temper":"martial","attempt":0},
  "华覈": {"family":"hua","motif":"1':1 3':1 1':1 6:1 | 2:2 6:2 |","lead":"flute","answer":"pluck","tempo":1.013,"tr":-2,"temper":"statesman","attempt":5},
  "沈莹": {"family":"hua","motif":"1:1.5> 6,:0.5 3:1 5:1 | 1:0.5 2:0.5 1:1 1:2 |","lead":"reed","answer":"pluck","tempo":1.051,"tr":-1,"temper":"martial","attempt":0},
  "吾彦": {"family":"hua","motif":"5:1.5> 2:0.5 1:1 5:1 | 6:1 2:1 5:2 |","lead":"bow","answer":"pluck","tempo":1.039,"tr":1,"temper":"martial","attempt":0},
  "孙邵": {"family":"hua","motif":"6:2 2':1 1':1 | 2':1 1':1 2':1 6:1 |","lead":"bow","answer":"pluck","tempo":0.987,"tr":-1,"temper":"statesman","attempt":1},
  "薛莹": {"family":"hua","motif":"2:1 3:1 2:1 1:0.5 6,:0.5 | 2:1 1:1 1:2~ |","lead":"pluck4","answer":"flute","tempo":0.957,"tr":-1,"temper":"scholar","attempt":4},
  "全端": {"family":"hua","motif":"3:1> 6,:0.5 1:0.5 3:1 1':1 | 3':0.5 6:0.5 5:1 1':2 |","lead":"reed","answer":"pluck","tempo":1.035,"tr":1,"temper":"martial","attempt":0},
  "陈宫": {"family":"hua","motif":"1:1 6,:0.5 1:0.5 2:2~ | 1:1 2:1 1:2 |","lead":"flute2","answer":"pluck","tempo":0.97,"tr":2,"temper":"scholar","attempt":11},
  "王允": {"family":"hua","motif":"3:1 2:1 1:1 2:0.5 3:0.5 | 5:1 3:1 1:2~ |","lead":"flute2","answer":"pluck","tempo":0.976,"tr":-2,"temper":"scholar","attempt":2},
  "蔡邕": {"family":"hua","motif":"6:1.5 2':0.5 1':1 2':1 | 1':2~ 6:2 |","lead":"pluck4","answer":"flute","tempo":0.933,"tr":2,"temper":"scholar","attempt":1},
  "皇甫嵩": {"family":"hua","motif":"2':1 1':1 6:1 2':0.5 3':0.5 | 2':1 6:3~ |","lead":"pluck4","answer":"flute","tempo":0.965,"tr":-1,"temper":"scholar","attempt":5},
  "朱儁": {"family":"hua","motif":"3:1> 5:0.5 6:0.5 3':1 3':1 | 3':0.5 1':0.5 5:1 1:2 |","lead":"reed","answer":"pluck","tempo":1.056,"tr":2,"temper":"martial","attempt":0},
  "卢植": {"family":"hua","motif":"6:1.5 5:0.5 6:1 5:1 | 6:1 3:1 1':1 6:1 |","lead":"flute","answer":"pluck","tempo":0.984,"tr":0,"temper":"statesman","attempt":0},
  "鲍信": {"family":"hua","motif":"2:1 3:0.5 6:0.5 5:2~ | 6:0.5 2:0.5 5,:1 1:2 |","lead":"pluck4","answer":"flute","tempo":0.977,"tr":-2,"temper":"scholar","attempt":16},
  "张邈": {"family":"hua","motif":"2':1 5:1 2':1 6:1 | 5:2 6:2 |","lead":"flute","answer":"pluck","tempo":1.009,"tr":2,"temper":"statesman","attempt":1},
  "臧洪": {"family":"hua","motif":"1:1 6,:1 1:2 | 2:1 5,:1 3:1 1:1 |","lead":"flute","answer":"pluck","tempo":0.989,"tr":-1,"temper":"statesman","attempt":4},
  "刘虞": {"family":"hua","motif":"6:1 1':1 5:1 6:1 | 5:1 3:1 5:1 6:1 |","lead":"pluck","answer":"flute","tempo":1.013,"tr":2,"temper":"statesman","attempt":1},
  "宋宪": {"family":"hua","motif":"6,:0.75> 1:0.25 3:1 6:2 | 5:0.5 2':0.5 1':1 6:2 |","lead":"reed","answer":"pluck","tempo":1.027,"tr":2,"temper":"martial","attempt":0},
  "魏续": {"family":"hua","motif":"5,:0.75> 6,:0.25 5,:1 5,:2 | 5,:1 6,:1 5:2 |","lead":"brass1","answer":"pluck","tempo":1.06,"tr":-2,"temper":"martial","attempt":0},
  "侯成": {"family":"hua","motif":"6,:1> 1:1 6,:0.5 1:0.5 3:1 | 1':0.5 2':0.5 5:1 6:2 |","lead":"reed","answer":"pluck","tempo":1.055,"tr":1,"temper":"martial","attempt":1},
  "杨奉": {"family":"hua","motif":"1':0.75> 2':0.25 3':1 5:2 | 6:1.5 5:0.5 5:2 |","lead":"brass1","answer":"pluck","tempo":1.046,"tr":0,"temper":"martial","attempt":0},
  "段煨": {"family":"hua","motif":"6:1 3:1 1:1 2:1 | 6,:1 1:1 6:2 |","lead":"bow","answer":"pluck","tempo":0.997,"tr":-1,"temper":"statesman","attempt":2},
  "董承": {"family":"hua","motif":"1':1> 2':0.5 1':0.5 3':1 5:1 | 6:1.5 5:0.5 5:2 |","lead":"bow","answer":"pluck","tempo":1.043,"tr":2,"temper":"martial","attempt":0},
  "袁谭": {"family":"hua","motif":"1':1> 6:0.5 5:0.5 3:1 5:1 | 1:0.5 5,:0.5 5,:1 5:2 |","lead":"brass1","answer":"pluck","tempo":1.035,"tr":-1,"temper":"martial","attempt":0},
  "袁熙": {"family":"hua","motif":"1':0.5> 6:0.5 5:1 3:1.5 1':0.5 | 6:1.5 5:0.5 5:2 |","lead":"reed","answer":"pluck","tempo":1.048,"tr":0,"temper":"martial","attempt":2},
  "袁尚": {"family":"hua","motif":"1':0.5> 2':0.5 1':1 2':1.5 1':0.5 | 5:0.5 3:0.5 2:1 5:2 |","lead":"bow","answer":"pluck","tempo":1.039,"tr":0,"temper":"martial","attempt":0},
  "高干": {"family":"hua","motif":"1':1> 2':1 5:0.5 6:0.5 5:1 | 1':1.5 2':0.5 5:2 |","lead":"brass1","answer":"pluck","tempo":1.046,"tr":0,"temper":"martial","attempt":1},
  "淳于琼": {"family":"hua","motif":"2':0.75> 5:0.25 6:1 5:2 | 3:0.5 6,:0.5 2:1 6:2 |","lead":"bow","answer":"pluck","tempo":1.037,"tr":-2,"temper":"martial","attempt":0},
  "韩猛": {"family":"hua","motif":"1:1.5> 5:0.5 3:1 1':1 | 3:1 1:1 1:2 |","lead":"reed","answer":"pluck","tempo":1.05,"tr":1,"temper":"martial","attempt":1},
  "马延": {"family":"hua","motif":"2':1> 5:0.5 2':0.5 6:1 5:1 | 1':1.5 5:0.5 6:2 |","lead":"brass1","answer":"pluck","tempo":1.05,"tr":0,"temper":"martial","attempt":1},
  "焦触": {"family":"hua","motif":"3:1.5> 5:0.5 2':1 1':1 | 3':0.5 2':0.5 1':1 1':2 |","lead":"reed","answer":"pluck","tempo":1.038,"tr":0,"temper":"martial","attempt":0},
  "辛评": {"family":"hua","motif":"2':1 1':1 6:1 5:0.5 2:0.5 | 1:1 6:3~ |","lead":"flute","answer":"pluck","tempo":0.95,"tr":-2,"temper":"scholar","attempt":0},
  "刘琦": {"family":"hua","motif":"1':1 3:1 5:2 | 3:1 2:1 5,:1 5:1 |","lead":"bow","answer":"pluck","tempo":0.998,"tr":-1,"temper":"statesman","attempt":0},
  "刘琮": {"family":"hua","motif":"2':1 1':1 2':1 3':1 | 1':1 6:1 5:1 6:1 |","lead":"flute","answer":"pluck","tempo":1.01,"tr":-2,"temper":"statesman","attempt":7},
  "张羡": {"family":"hua","motif":"2':1 3':1 5:1 2:1 | 1:1 6:3 |","lead":"pluck","answer":"flute","tempo":1.006,"tr":2,"temper":"statesman","attempt":6},
  "韩玄": {"family":"hua","motif":"3:0.75> 5:0.25 1':1 6:2 | 3':1.5 2':0.5 1':2 |","lead":"reed","answer":"pluck","tempo":1.027,"tr":-1,"temper":"martial","attempt":1},
  "刘磐": {"family":"hua","motif":"6,:1> 3:1 5:0.5 3:0.5 5:1 | 3:1 6:3 |","lead":"brass1","answer":"pluck","tempo":1.03,"tr":-1,"temper":"martial","attempt":0},
  "苏飞": {"family":"hua","motif":"1:1> 3:0.5 6:0.5 1':1 6:1 | 5:1.5 3:0.5 1:2 |","lead":"reed","answer":"pluck","tempo":1.059,"tr":-1,"temper":"martial","attempt":0},
  "韩嵩": {"family":"hua","motif":"6:2~ 5:1 3:1 | 6,:0.5 1:0.5 6,:1 6:2 |","lead":"flute","answer":"pluck","tempo":0.976,"tr":0,"temper":"scholar","attempt":1},
  "宋忠": {"family":"hua","motif":"1':1.5 6:0.5 1':1 2':1 | 3':1 6:1 5:2~ |","lead":"flute2","answer":"pluck","tempo":0.953,"tr":-1,"temper":"scholar","attempt":0},
  "司马徽": {"family":"hua","motif":"2':1.5 1':0.5 3:1 5:1 | 6:0.5 1':0.5 6:1 6:2~ |","lead":"flute2","answer":"pluck","tempo":0.976,"tr":-2,"temper":"scholar","attempt":2},
  "庞德公": {"family":"hua","motif":"3:1 5:1 3:1 5:0.5 3:0.5 | 2:2~ 1:2 |","lead":"flute2","answer":"pluck","tempo":0.962,"tr":0,"temper":"scholar","attempt":2},
  "黄承彦": {"family":"hua","motif":"6:1 5:0.5 6:0.5 1':2~ | 6:0.5 3':0.5 2':1 5:2 |","lead":"flute2","answer":"pluck","tempo":0.969,"tr":-2,"temper":"scholar","attempt":4},
  "石韬": {"family":"hua","motif":"1':1 6:1 5:1 6:1 | 1':1 5:3 |","lead":"bow","answer":"pluck","tempo":1.004,"tr":1,"temper":"statesman","attempt":6},
  "孟建": {"family":"hua","motif":"6:1 1':1 3:1 2:1 | 3:1 6:1 5:2 |","lead":"pluck","answer":"flute","tempo":0.992,"tr":2,"temper":"statesman","attempt":0},
  "庞羲": {"family":"hua","motif":"1:2 5:1 6:1 | 1':1 6:1 1:2 |","lead":"bow","answer":"pluck","tempo":1.011,"tr":0,"temper":"statesman","attempt":0},
  "赵韪": {"family":"hua","motif":"5:0.5> 3:0.5 6:1 1':1.5 6:0.5 | 2:1.5 1:0.5 5:2 |","lead":"reed","answer":"pluck","tempo":1.037,"tr":2,"temper":"martial","attempt":0},
  "李异": {"family":"hua","motif":"6:1> 2:1 5:0.5 2':0.5 3':1 | 2':1.5 1':0.5 6:2 |","lead":"reed","answer":"pluck","tempo":1.022,"tr":1,"temper":"martial","attempt":2},
  "王累": {"family":"hua","motif":"2:1 1:0.5 2:0.5 3:2~ | 1':0.5 3':0.5 3':1 1':2 |","lead":"pluck4","answer":"flute","tempo":0.963,"tr":-1,"temper":"scholar","attempt":7},
  "郑度": {"family":"hua","motif":"1':1 5:1 3:1 2:0.5 1:0.5 | 6,:1 6:3~ |","lead":"flute2","answer":"pluck","tempo":0.953,"tr":0,"temper":"scholar","attempt":1},
  "刘璝": {"family":"hua","motif":"1':1.5> 3':0.5 5:1 1':1 | 6:1.5 5:0.5 5:2 |","lead":"bow","answer":"pluck","tempo":1.044,"tr":0,"temper":"martial","attempt":1},
  "吴兰": {"family":"hua","motif":"1:0.75> 5,:0.25 2:1 3:2 | 2:1 6,:1 1:2 |","lead":"reed","answer":"pluck","tempo":1.044,"tr":-1,"temper":"martial","attempt":0},
  "费观": {"family":"hua","motif":"6:1 5:1 1:1 6,:1 | 6,:2 6:2 |","lead":"flute","answer":"pluck","tempo":0.995,"tr":1,"temper":"statesman","attempt":0},
  "刘循": {"family":"hua","motif":"1:0.75> 5,:0.25 6,:1 5,:2 | 6,:1 1:3 |","lead":"brass1","answer":"pluck","tempo":1.037,"tr":-1,"temper":"martial","attempt":1},
  "阎行": {"family":"hua","motif":"1:1> 3:0.5 6:0.5 5:1 1:1 | 3:1 6,:1 1:2 |","lead":"bow","answer":"pluck","tempo":1.052,"tr":0,"temper":"martial","attempt":1},
  "杨秋": {"family":"hua","motif":"2':1> 5:0.5 2':0.5 1':1 3':1 | 5:0.5 3:0.5 6,:1 6:2 |","lead":"bow","answer":"pluck","tempo":1.055,"tr":1,"temper":"martial","attempt":0},
  "梁兴": {"family":"hua","motif":"2':0.75> 3':0.25 1':1 2':2 | 1':1 2':1 6:2 |","lead":"bow","answer":"pluck","tempo":1.054,"tr":-2,"temper":"martial","attempt":0},
  "程银": {"family":"hua","motif":"1:0.75> 2:0.25 1:1 3:2 | 1':0.5 6:0.5 1':1 1:2 |","lead":"bow","answer":"pluck","tempo":1.053,"tr":-1,"temper":"martial","attempt":1},
  "昌豨": {"family":"hua","motif":"6,:1.5> 6,:0.5 1:1 6,:1 | 1:0.5 6,:0.5 1:1 6:2 |","lead":"brass1","answer":"pluck","tempo":1.048,"tr":2,"temper":"martial","attempt":1},
  "孙观": {"family":"hua","motif":"1':1> 3:0.5 6:0.5 2:1 3:1 | 6,:1 5:3 |","lead":"bow","answer":"pluck","tempo":1.026,"tr":1,"temper":"martial","attempt":0},
  "尹礼": {"family":"hua","motif":"5:1.5> 2':0.5 1':1 2':1 | 3':1.5 6:0.5 5:2 |","lead":"brass1","answer":"pluck","tempo":1.022,"tr":-2,"temper":"martial","attempt":0},
  "管亥": {"family":"hua","motif":"5:0.75> 2:0.25 6,:1 3:2 | 5:0.5 6:0.5 3:1 5:2 |","lead":"bow","answer":"pluck","tempo":1.057,"tr":-2,"temper":"martial","attempt":0},
  "左慈": {"family":"hua","motif":"1:2~ 2:1 3:1 | 5:0.5 3:0.5 5:1 1':2 |","lead":"pluck4","answer":"flute","tempo":0.944,"tr":-2,"temper":"scholar","attempt":7},
  "于吉": {"family":"hua","motif":"3:1 2:0.5 3:0.5 5:2~ | 6:0.5 5:0.5 6:1 1':2 |","lead":"flute","answer":"pluck","tempo":0.959,"tr":-1,"temper":"scholar","attempt":1},
  "胡昭": {"family":"hua","motif":"3:1 5:1 6:1 1':0.5 2':0.5 | 3':1 1':3~ |","lead":"flute2","answer":"pluck","tempo":0.968,"tr":1,"temper":"scholar","attempt":0},
  "治元多": {"family":"steppe","motif":"6:1> 3:1 2:0.5 1:0.5 5:1 | 2':1.5 1':0.5 6:2 |","lead":"brass1","answer":"pluck","tempo":1.026,"tr":-1,"temper":"martial","attempt":0},
  "伊健妓妾": {"family":"steppe","motif":"6:0.75> 5:0.25 1':1 5:2 | 6:1 2':1 6:2 |","lead":"bow","answer":"pluck","tempo":1.042,"tr":-1,"temper":"martial","attempt":0},
  "杨千万": {"family":"steppe","motif":"6:1> 1':1 5:0.5 3:0.5 5:1 | 2':0.5 5:0.5 3:1 6:2 |","lead":"reed","answer":"pluck","tempo":1.055,"tr":-1,"temper":"martial","attempt":0},
  "迷当": {"family":"steppe","motif":"6:1> 3':1 2':0.5 3':0.5 1':1 | 3:1.5 6,:0.5 6:2 |","lead":"bow","answer":"pluck","tempo":1.028,"tr":2,"temper":"martial","attempt":0},
  "治无戴": {"family":"steppe","motif":"5:1.5> 1:0.5 3:1 1:1 | 5,:1 5:3 |","lead":"bow","answer":"pluck","tempo":1.027,"tr":1,"temper":"martial","attempt":0},
  "秃发树机能": {"family":"steppe","motif":"2':1.5> 5:0.5 6:1 2:1 | 6,:1.5 2:0.5 6:2 |","lead":"reed","answer":"pluck","tempo":1.031,"tr":-2,"temper":"martial","attempt":0},
  "鲁昔": {"family":"steppe","motif":"1:0.5> 5:0.5 2':1 6:1.5 1':0.5 | 6:0.5 3:0.5 5:1 1:2 |","lead":"bow","answer":"pluck","tempo":1.048,"tr":-2,"temper":"martial","attempt":0},
  "埃拉加巴": {"family":"roman","motif":"2:1 3:1 4:1 6:1 | 2':1 3':1 1':2 |","lead":"bow","answer":"pluck","tempo":1.016,"tr":-2,"temper":"statesman","attempt":4},
  "塞·亚历山": {"family":"roman","motif":"7:1 3':1 1':1 7:1 | 4:1 5:3 |","lead":"flute","answer":"pluck","tempo":0.995,"tr":2,"temper":"statesman","attempt":3},
  "戈尔迪三世": {"family":"roman","motif":"6:1 1':1 7:1 1':1 | 7:2 5:2 |","lead":"bow","answer":"pluck","tempo":0.993,"tr":-1,"temper":"statesman","attempt":2},
  "加里恩努斯": {"family":"roman","motif":"7:1 1':0.5 2':0.5 3':2~ | 6:0.5 3:0.5 2:1 5:2 |","lead":"flute2","answer":"pluck","tempo":0.962,"tr":-2,"temper":"scholar","attempt":8},
  "加卢斯": {"family":"roman","motif":"1:1.5 4:0.5 6:1 5:1 | 4:1 1':3 |","lead":"bow","answer":"pluck","tempo":1.006,"tr":-1,"temper":"statesman","attempt":0},
  "埃米利安": {"family":"roman","motif":"5:1.5> 4:0.5 2:1 3:1 | 1:0.5 2:0.5 6,:1 5:2 |","lead":"bow","answer":"pluck","tempo":1.06,"tr":2,"temper":"martial","attempt":0},
  "波斯图穆斯": {"family":"roman","motif":"3:1> 4:0.5 5:0.5 7:1 1':1 | 7:1 1':3 |","lead":"bow","answer":"pluck","tempo":1.037,"tr":2,"temper":"martial","attempt":1},
  "克劳狄二世": {"family":"roman","motif":"1':1> 4:0.5 3:0.5 4:1 7:1 | 4:1 3:1 6:2 |","lead":"reed","answer":"pluck","tempo":1.056,"tr":1,"temper":"martial","attempt":0},
  "奥勒良": {"family":"roman","motif":"6,:1> 7,:1 1:0.5 7,:0.5 2:1 | 7,:1 1:1 6:2 |","lead":"bow","answer":"pluck","tempo":1.056,"tr":-2,"temper":"martial","attempt":0},
  "普罗布斯": {"family":"roman","motif":"1':0.5> 3':0.5 1':1 2':1.5 3':0.5 | 6:1.5 3:0.5 6:2 |","lead":"brass1","answer":"pluck","tempo":1.02,"tr":2,"temper":"martial","attempt":1},
  "戴克里先": {"family":"roman","motif":"3:1 4:1 1:2 | 7,:1 3:1 2:1 1:1 |","lead":"pluck","answer":"flute","tempo":0.995,"tr":1,"temper":"statesman","attempt":1},
  "奥雷奥卢斯": {"family":"roman","motif":"5,:1> 6,:0.5 2:0.5 4:1 5:1 | 6:0.5 3:0.5 6:1 5:2 |","lead":"reed","answer":"pluck","tempo":1.023,"tr":-2,"temper":"martial","attempt":0},
  "德克西普斯": {"family":"roman","motif":"7:1 4:0.5 7:0.5 3':2~ | 4:0.5 5:0.5 6:1 6:2 |","lead":"pluck4","answer":"flute","tempo":0.95,"tr":-2,"temper":"scholar","attempt":6},
  "朗基努斯": {"family":"roman","motif":"7:1.5 1':0.5 2':1 3':1 | 4:0.5 3:0.5 4:1 5:2~ |","lead":"flute","answer":"pluck","tempo":0.98,"tr":1,"temper":"scholar","attempt":0},
  "波菲利": {"family":"roman","motif":"7:1 6:1 7:1 6:0.5 5:0.5 | 4:1 6:3~ |","lead":"flute2","answer":"pluck","tempo":0.976,"tr":-2,"temper":"scholar","attempt":2},
  "丢番图": {"family":"roman","motif":"7:1 1':1 7:1 1':0.5 3':0.5 | 4:2~ 5:2 |","lead":"flute2","answer":"pluck","tempo":0.968,"tr":-2,"temper":"scholar","attempt":1},
  "格列高利": {"family":"roman","motif":"1':1.5 2':0.5 3':1 4:1 | 3:1 2:1 6:2~ |","lead":"flute2","answer":"pluck","tempo":0.953,"tr":0,"temper":"scholar","attempt":6},
  "狄奥尼修斯": {"family":"roman","motif":"6:1.5 5:0.5 4:1 5:1 | 6:1 5:1 6:2~ |","lead":"pluck4","answer":"flute","tempo":0.95,"tr":-1,"temper":"scholar","attempt":0},
  "加尔吉利": {"family":"roman","motif":"7:1> 1':0.5 2':0.5 1':1 7:1 | 6:1 1':1 5:2 |","lead":"bow","answer":"pluck","tempo":1.048,"tr":2,"temper":"martial","attempt":0},
  "维克托里努": {"family":"roman","motif":"6:1> 7:1 6:0.5 4:0.5 7:1 | 1':0.5 2':0.5 6:1 6:2 |","lead":"bow","answer":"pluck","tempo":1.044,"tr":-1,"temper":"martial","attempt":1},
  "维多利亚": {"family":"roman","motif":"7:1 2':1^ 3':1 2':0.5 1':0.5 | 7:0.5 6:0.5 7:1 6:2~ |","lead":"pluck4","answer":"flute","tempo":0.979,"tr":-2,"temper":"scholar","attempt":5},
  "泰特里库斯": {"family":"roman","motif":"1:2 4:1 3:1 | 4:1 1:3 |","lead":"flute","answer":"pluck","tempo":0.98,"tr":-1,"temper":"statesman","attempt":1},
  "苏克西安": {"family":"roman","motif":"5,:1> 5,:1 7,:0.5 2:0.5 4:1 | 7:1 4:1 5:2 |","lead":"reed","answer":"pluck","tempo":1.051,"tr":1,"temper":"martial","attempt":0},
  "塞尼乌斯": {"family":"roman","motif":"6:1 5:1 6:1 4:1 | 3:1 2:1 1:1 5:1 |","lead":"pluck","answer":"flute","tempo":1.017,"tr":-2,"temper":"statesman","attempt":0},
  "萨洛尼娜": {"family":"roman","motif":"2:1 3:0.5^ 6:0.5 7:2~ | 2':0.5 6:0.5 4:1 1:2 |","lead":"flute2","answer":"pluck","tempo":0.947,"tr":-1,"temper":"scholar","attempt":1},
  "卡利尼库斯": {"family":"arabia","motif":"7:1.5 4:0.5 5:1 7:1 | 6:0.5 7:0.5 6:1 5:2~ |","lead":"pluck4","answer":"flute","tempo":0.961,"tr":1,"temper":"scholar","attempt":0},
  "尤·特伦提": {"family":"roman","motif":"1:1> 4:0.5 1:0.5 6,:1 7,:1 | 1:0.5 7,:0.5 6,:1 1:2 |","lead":"bow","answer":"pluck","tempo":1.043,"tr":0,"temper":"martial","attempt":2},
  "莫基摩斯": {"family":"arabia","motif":"6,:1.5> 7,:0.5 6,:1 2:1 | 3:1.5 4:0.5 6:2 |","lead":"brass1","answer":"pluck","tempo":1.045,"tr":-2,"temper":"martial","attempt":0},
  "卡利斯提尼": {"family":"roman","motif":"3:1 4:1 7:1 1':1 | 6:2 1':2 |","lead":"pluck","answer":"flute","tempo":0.98,"tr":2,"temper":"statesman","attempt":0},
  "奥登纳图斯": {"family":"arabia","motif":"3:1> 6:0.5 3:0.5 5:1 2:1 | 3:1 1:3 |","lead":"bow","answer":"pluck","tempo":1.057,"tr":0,"temper":"martial","attempt":0},
  "芝诺比娅": {"family":"arabia","motif":"2:1.5 1:0.5^ 3:1 2:1 | 1:2~ 1:2 |","lead":"flute2","answer":"pluck","tempo":0.954,"tr":1,"temper":"scholar","attempt":0},
  "扎布达斯": {"family":"arabia","motif":"3:0.5> 4:0.5 3:1 7,:1.5 6,:0.5 | 4,:1 1:3 |","lead":"reed","answer":"pluck","tempo":1.033,"tr":-1,"temper":"martial","attempt":0},
  "扎拜": {"family":"arabia","motif":"6:0.75> 3:0.25 4:1 5:2 | 6:1.5 5:0.5 6:2 |","lead":"bow","answer":"pluck","tempo":1.022,"tr":-1,"temper":"martial","attempt":1},
  "沃罗德": {"family":"arabia","motif":"7:1.5 4:0.5 3:1 1:1 | 2:1 1:1 2:1 5:1 |","lead":"flute","answer":"pluck","tempo":1.009,"tr":1,"temper":"statesman","attempt":4},
  "哈杜丹": {"family":"arabia","motif":"7:1 5:1 1':1 2':0.5 3':0.5 | 2':0.5 1':0.5 7:1 5:2~ |","lead":"pluck4","answer":"flute","tempo":0.958,"tr":-1,"temper":"scholar","attempt":7},
  "沙普尔一世": {"family":"persia","motif":"3:1.5> 7,:0.5 3:1 2:1 | 3:1 4:1 1:2 |","lead":"reed","answer":"pluck","tempo":1.056,"tr":2,"temper":"martial","attempt":0},
  "摩尼": {"family":"persia","motif":"5:1 2:1 1:1 3:0.5 4:0.5 | 5:2~ 5:2 |","lead":"flute","answer":"pluck","tempo":0.976,"tr":1,"temper":"scholar","attempt":6},
  "巴赫拉姆": {"family":"persia","motif":"1:1.5> 4:0.5 6:1 1':1 | 7:1 1':1 1':2 |","lead":"bow","answer":"pluck","tempo":1.032,"tr":0,"temper":"martial","attempt":0},
  "哈马扎斯普": {"family":"persia","motif":"1:0.5> 3:0.5 4:1 5:1.5 1':0.5 | 7:0.5 6:0.5 7:1 1':2 |","lead":"brass1","answer":"pluck","tempo":1.04,"tr":-1,"temper":"martial","attempt":2},
  "梯里达三世": {"family":"persia","motif":"1':1> 5:1 6:0.5 7:0.5 6:1 | 7:0.5 1':0.5 7:1 6:2 |","lead":"reed","answer":"pluck","tempo":1.045,"tr":1,"temper":"martial","attempt":1},
  "帕桑": {"family":"nile","motif":"2:2 5:1 6:1 | 7:1 2':1 1':1 1':1 |","lead":"bow","answer":"pluck","tempo":0.984,"tr":-1,"temper":"statesman","attempt":4},
  "塔米": {"family":"nile","motif":"6:1 7:1 6:1 7:1 | 4:1 6:3 |","lead":"bow","answer":"pluck","tempo":0.995,"tr":-2,"temper":"statesman","attempt":1},
  "霍尔纳克": {"family":"nile","motif":"6:1 7:1 1':1 3':0.5 2':0.5 | 3':0.5 2':0.5 1':1 6:2~ |","lead":"flute","answer":"pluck","tempo":0.963,"tr":1,"temper":"scholar","attempt":0},
  "努富齐": {"family":"arabia","motif":"6:1.5> 5:0.5 4:1 7:1 | 2':0.5 7:0.5 1':1 6:2 |","lead":"brass1","answer":"pluck","tempo":1.031,"tr":2,"temper":"martial","attempt":0},
  "米尔齐": {"family":"arabia","motif":"7:1.5> 2':0.5 3':1 6:1 | 5:1.5 3:0.5 5:2 |","lead":"brass1","answer":"pluck","tempo":1.025,"tr":1,"temper":"martial","attempt":1},
  "瑙洛巴图斯": {"family":"north","motif":"6:1.5> 7:0.5 4:1 5:1 | 6:1.5 2':0.5 6:2 |","lead":"reed","answer":"pluck","tempo":1.027,"tr":2,"temper":"martial","attempt":0},
  "雷斯帕": {"family":"north","motif":"1:1.5> 7,:0.5 5,:1 1:1 | 7,:1.5 5,:0.5 1:2 |","lead":"bow","answer":"pluck","tempo":1.029,"tr":2,"temper":"martial","attempt":0},
  "韦杜科": {"family":"north","motif":"7:1.5> 4:0.5 5:1 6:1 | 4:0.5 5:0.5 3:1 5:2 |","lead":"reed","answer":"pluck","tempo":1.048,"tr":-1,"temper":"martial","attempt":0},
  "图鲁阿尔": {"family":"north","motif":"1':0.75> 7:0.25 3':1 5:2 | 4:1 6:3 |","lead":"brass1","answer":"pluck","tempo":1.033,"tr":2,"temper":"martial","attempt":0},
  "法斯提达": {"family":"north","motif":"7:0.75> 1':0.25 4:1 5:2 | 6:1.5 2':0.5 5:2 |","lead":"bow","answer":"pluck","tempo":1.057,"tr":0,"temper":"martial","attempt":0},
  "坎纳鲍德斯": {"family":"north","motif":"6,:1.5> 2:0.5 1:1 2:1 | 5:1.5 3:0.5 6:2 |","lead":"bow","answer":"pluck","tempo":1.056,"tr":2,"temper":"martial","attempt":0},
  "塞姆农": {"family":"north","motif":"1':1> 2':0.5 5:0.5 1':1 2':1 | 1':1 3':1 6:2 |","lead":"bow","answer":"pluck","tempo":1.029,"tr":2,"temper":"martial","attempt":0},
  "伊吉洛": {"family":"north","motif":"5:0.5> 7:0.5 1':1 4:1.5 6:0.5 | 4:1 5:3 |","lead":"reed","answer":"pluck","tempo":1.052,"tr":-2,"temper":"martial","attempt":0},
  "雷斯库五世": {"family":"steppe","motif":"3:1 2:1 3:1 2:0.5 1:0.5 | 6,:0.5 1:0.5 2:1 1:2~ |","lead":"flute","answer":"pluck","tempo":0.968,"tr":2,"temper":"scholar","attempt":12},
  "法尔桑泽斯": {"family":"steppe","motif":"1:0.75> 2:0.25 3:1 2:2 | 5:0.5 1:0.5 3:1 1':2 |","lead":"reed","answer":"pluck","tempo":1.047,"tr":-1,"temper":"martial","attempt":0},
  "泰拉涅斯": {"family":"steppe","motif":"1:0.5> 3:0.5 2:1 3:1.5 1':0.5 | 2':1 1':3 |","lead":"reed","answer":"pluck","tempo":1.059,"tr":-2,"temper":"martial","attempt":3},
  "洛西奥": {"family":"north","motif":"5:1.5> 1':0.5 2':1 1':1 | 2':1.5 7:0.5 5:2 |","lead":"reed","answer":"pluck","tempo":1.026,"tr":-2,"temper":"martial","attempt":0},
  "凯布雷": {"family":"north","motif":"6:1> 5:1 1':0.5 6:0.5 7:1 | 2':1 1':1 6:2 |","lead":"brass1","answer":"pluck","tempo":1.038,"tr":-1,"temper":"martial","attempt":1},
  "弗格斯": {"family":"north","motif":"7:1> 3':0.5 7:0.5 3':1 5:1 | 1':0.5 7:0.5 4:1 5:2 |","lead":"reed","answer":"pluck","tempo":1.032,"tr":-2,"temper":"martial","attempt":0},
  "菲亚哈": {"family":"north","motif":"5:0.75> 7:0.25 2':1 5:2 | 4:0.5 2:0.5 6,:1 5:2 |","lead":"reed","answer":"pluck","tempo":1.022,"tr":-1,"temper":"martial","attempt":0},
  "奥斯卡": {"family":"north","motif":"5:0.5> 3:0.5 4:1 5:1.5 4:0.5 | 5:1.5 4:0.5 5:2 |","lead":"bow","answer":"pluck","tempo":1.023,"tr":-1,"temper":"martial","attempt":1},
  "卡伊尔特": {"family":"north","motif":"7:1> 1':1 7:0.5 3':0.5 7:1 | 3':1.5 7:0.5 5:2 |","lead":"reed","answer":"pluck","tempo":1.039,"tr":2,"temper":"martial","attempt":1},
  "誉田别": {"family":"wa","motif":"4:2 6:1 1:1 | 3:1 4:3 |","lead":"flute","answer":"pluck","tempo":1.017,"tr":-2,"temper":"statesman","attempt":0},
  "香坂王": {"family":"wa","motif":"6:1> 7:1 6:0.5 1:0.5 3:1 | 1:1 6:3 |","lead":"brass1","answer":"pluck","tempo":1.034,"tr":1,"temper":"martial","attempt":0},
  "千熊长彦": {"family":"wa","motif":"7:1 3':1 1':1 3':1 | 1':1 4:3 |","lead":"pluck","answer":"flute","tempo":0.989,"tr":-2,"temper":"statesman","attempt":1},
  "葛城袭津彦": {"family":"wa","motif":"1:1> 4:0.5 1':0.5 3':1 4:1 | 1:1.5 1:0.5 1':2 |","lead":"brass1","answer":"pluck","tempo":1.027,"tr":1,"temper":"martial","attempt":1},
  "然弗": {"family":"han3","motif":"5:1.5 1':0.5 6:1 1':1 | 3':1 5:3 |","lead":"bow","answer":"pluck","tempo":0.987,"tr":2,"temper":"statesman","attempt":0},
  "药卢": {"family":"han3","motif":"5:1 3:1 2:1 5:1 | 6:1 5:3 |","lead":"flute","answer":"pluck","tempo":0.991,"tr":-1,"temper":"statesman","attempt":0},
  "达贾": {"family":"han3","motif":"6,:0.5> 1:0.5 3:1 5:1.5 3:0.5 | 2:1.5 6,:0.5 6,:2 |","lead":"brass1","answer":"pluck","tempo":1.046,"tr":2,"temper":"martial","attempt":0},
  "阴友": {"family":"han3","motif":"6:1 1':1 5:2 | 3:2 5:2 |","lead":"bow","answer":"pluck","tempo":0.984,"tr":-1,"temper":"statesman","attempt":6},
  "刘渊": {"family":"steppe","motif":"1:1 6,:1 5,:1 6,:0.5 5,:0.5 | 1:0.5 2:0.5 6:1 1:2~ |","lead":"flute","answer":"pluck","tempo":0.952,"tr":0,"temper":"scholar","attempt":9},
  "刘宣": {"family":"steppe","motif":"6:1 1':1 6:1 1':0.5 2':0.5 | 5:1 2':1 5:2~ |","lead":"pluck4","answer":"flute","tempo":0.953,"tr":-2,"temper":"scholar","attempt":2},
  "库贤": {"family":"steppe","motif":"1':1 2':1 3':1 5:0.5 2:0.5 | 3:0.5 2:0.5 3:1 5:2~ |","lead":"flute2","answer":"pluck","tempo":0.963,"tr":0,"temper":"scholar","attempt":2},
  "悉鹿": {"family":"steppe","motif":"1:1> 3:0.5 1:0.5 5,:1 6,:1 | 1:0.5 5,:0.5 2:1 1:2 |","lead":"brass1","answer":"pluck","tempo":1.047,"tr":2,"temper":"martial","attempt":0},
  "龙安": {"family":"oasis","motif":"6:1.5> 1':0.5 5:1 #4:1 | 5:1 6:3 |","lead":"reed","answer":"pluck","tempo":1.02,"tr":1,"temper":"martial","attempt":1},
  "埃胡瓦拉": {"family":"indic","motif":"6:2 7:1 #4:1 | 5:2 6:2 |","lead":"bow","answer":"pluck","tempo":1.012,"tr":-2,"temper":"statesman","attempt":4},
  "摩诃犀那": {"family":"indic","motif":"3:1 7,:1 1:1 7,:1 | 6,:1 3:1 6:1 1':1 |","lead":"pluck","answer":"flute","tempo":1.002,"tr":-1,"temper":"statesman","attempt":0},
  };
})();

;
/* ==== js/music-stings.js ==== */
'use strict';
/* ==========================================================================
   三国志-霸王的世界 · 第四版 · 指令短乐（DOMESTIC-FX §8；INTEGRATION §10.3）
   34 段短乐（21 段指令与时刻 + ENGAGEMENT 增补的 13 段），简谱记法同 js/music.js。
   数据（STINGS、ROLE、FAMILY_INST、FAMILY_DEG、remapDegrees）逐字照搬 design-v4/domestic/stings.js（规格的参照原型；
   tests/music-stings.js 断言两边一致），build() 另给有音高的打击乐补上 note（kempul、kenong、gongageng、dayan …
   在鼓谱轨上没有音高会算出 NaN，与 music-suites.js 的 PITCHED_KIT 相同）。

   每段短乐分节：A 动作（确定的指令 2 小节，机会类指令 1 小节 = 尝试）· N 普通（机会类 1 小节）· G 好 · X 大成 · M 失手。
   形式：normal = A（或 A N）· good = A G · great = A X · miss = A M。
   登记的曲目键：'sting:<id>'（普通）· 'sting:<id>:good' · 'sting:<id>:great' · 'sting:<id>:miss'，
   各文化家族另有 'sting:<id>[:tier]@<family>'（乐器角色与调式色彩，§8.3）。载入时登记全部 12 个家族
   （34 × 档 × 12 = 1 284 个键；只存对象，编译与采样都在第一次播放时才做）。
   「快速」演出只奏尾段（§3.5）：'sting:<id>~tag[:tier][@family]'（只含 G / X / M / N 一节；普通档为 A 节），
   由 tagKey() 按需派生（_derived，不列入 SG.Music.keys()）。SG.Sfx.cmdSting(id + '~tag', tier) 即可播放。

   SG.MusicStings.ids                                → 34 个编号
   SG.MusicStings.FAMILIES                           → 12 个文化家族
   SG.MusicStings.key(id, tier?, family?, answerFamily?) → 已登记的键（缺的家族 / 应答家族当场生成并登记）
   SG.MusicStings.tagKey(id, tier?, family?)         → 只含尾段的派生键（快速档）
   SG.MusicStings.sections(key)                      → { A: 秒, tag: 秒, total, form }（按曲目的 bpm 与节拍算，不需要编译）
   SG.MusicStings.forms(id) / build(id, family, answerFamily) / registerAll() / STINGS / ROLE / FAMILY_INST / FAMILY_DEG / remapDegrees
   SG.MusicStings.familyOf(culture)                  → 文化代号（18 种）→ 家族（CITY-VIEW §3.1）
   ========================================================================== */
(function () {
  const W = typeof window !== 'undefined' ? window : globalThis;
  const SG = (W.SG = W.SG || {});

  const ROLE = {
    dizi: 'flute', xiao: 'flute2', erhu: 'bow', zheng: 'pluck', pipa: 'pluck', yangqin: 'pluck2', ruan: 'pluck3', qin: 'pluck4',
    bianzhong: 'bell', suona: 'reed', horns: 'brass', horn: 'brass1', sheng: 'pad', choir: 'choir', choirOo: 'choir2', strings: 'strings',
    lowstr: 'bass', pizz: 'pizz', timpani: 'timp', stab: 'stab',
    dagu: 'drum', tanggu: 'drum2', muyu: 'wood', bangzi: 'wood2', ban: 'wood3', luo: 'gong', xiaoluo: 'gong2', bo: 'cymbal', tamtam: 'tamtam',
  };
  const FAMILY_INST = {
    hua: {},
    han3: { flute: 'daegeum', flute2: 'daegeum', bow: 'haegeum', pluck: 'gayageum', pluck2: 'gayageum', pluck4: 'gayageum', reed: 'piri', drum: 'buk', drum2: 'janggu', gong: 'jing', gong2: 'kkwaeng', cymbal: 'kkwaeng' },
    wa: { flute: 'shinobue', flute2: 'shakuhachi', bow: 'shakuhachi', pluck: 'koto', pluck2: 'koto', pluck3: 'koto', pluck4: 'koto', reed: 'shinobue', drum: 'taiko', drum2: 'taiko' },
    steppe: { flute: 'whistle', flute2: 'overtone', bow: 'morin', pluck: 'dombra', pluck2: 'dombra', pluck3: 'dombra', pluck4: 'dombra', pad: 'kargyraa', drum: 'shamandrum', drum2: 'shamandrum', wood: 'hoof', wood2: 'hoof' },
    oasis: { flute: 'ney', flute2: 'ney', bow: 'kamancheh', pluck2: 'santur', pluck4: 'oud', pad: 'drones', drum: 'daf', drum2: 'darbuka', wood: 'darbuka' },
    indic: { flute: 'bansuri', flute2: 'bansuri', bow: 'bansuri', pluck: 'sitar', pluck2: 'sitar', pluck3: 'sitar', pluck4: 'sitar', pad: 'drones', drum: 'bayan', drum2: 'dayan', wood: 'dayan', bell: 'gender' },
    persia: { flute: 'ney', flute2: 'ney', bow: 'kamancheh', pluck: 'santur', pluck2: 'santur', pluck3: 'oud', pluck4: 'oud', reed: 'zurna', pad: 'drones', drum: 'daf', drum2: 'daf', wood: 'darbuka' },
    arabia: { flute: 'ney', flute2: 'ney', bow: 'kamancheh', pluck: 'oud', pluck2: 'qanun', pluck3: 'oud', pluck4: 'oud', reed: 'zurna', pad: 'drones', drum: 'darbuka', drum2: 'daf', wood: 'darbuka', cymbal: 'crotala' },
    nile: { flute: 'ney', flute2: 'ney', bow: 'ney', pluck: 'harp', pluck2: 'harp', pluck3: 'harp', pluck4: 'harp', reed: 'aulos', pad: 'drones', drum: 'frame', drum2: 'frame', cymbal: 'crotala', gong2: 'crotala' },
    roman: { flute: 'aulos', flute2: 'aulos', bow: 'aulos', pluck: 'harp', pluck2: 'harp', pluck3: 'harp', pluck4: 'harp', reed: 'aulos', brass: 'cornu', brass1: 'cornu', drum: 'wardrum', drum2: 'frame', cymbal: 'crotala', gong2: 'crotala' },
    north: { flute: 'whistle', flute2: 'whistle', bow: 'whistle', pluck: 'harp', pluck2: 'harp', pluck3: 'harp', pluck4: 'harp', reed: 'chanter', brass1: 'cornu', pad: 'drones', drum: 'bodhran', drum2: 'bodhran', wood: 'frame' },
    nanhai: { flute: 'suling', flute2: 'suling', bow: 'suling', pluck: 'saron', pluck2: 'gender', pluck3: 'saron', pluck4: 'gender', bell: 'bonang', drum: 'kendang', drum2: 'kendang', gong: 'kempul', gong2: 'kenong', cymbal: 'kenong', tamtam: 'gongageng' },
  };
  // scale colour: intervals ABOVE THE STING'S TONIC → regional mode (semitones; only major intervals are bent, so the
  // minor (羽) stings keep their shape and every sting keeps its tonic). Applied to note tokens only.
  const FAMILY_DEG = {
    hua: null, han3: null, steppe: null, oasis: null, nanhai: null, north: null, nile: null,
    wa: { 2: 1, 4: 5, 9: 8 },        // 都节（In / Miyako-bushi: 1 b2 4 5 b6）
    indic: { 2: 1, 9: 8 },           // Bhairav colour (b2, b6)
    persia: { 2: 1, 4: 3, 9: 8 },    // Shur colour (b2, b3, b6)
    arabia: { 2: 1, 9: 8 },          // Hijaz colour (b2, 3, b6)
    roman: { 4: 3 },                 // Dorian colour (b3)
  };
  const DEG_SEMI = [0, 0, 2, 4, 5, 7, 9, 11];
  const SPELL = ['1', 'b2', '2', 'b3', '3', '4', '#4', '5', 'b6', '6', 'b7', '7'];
  function absOf(acc, d, marks) {
    let o = 0; for (const ch of marks) o += ch === "'" ? 1 : -1;
    return 12 * o + DEG_SEMI[+d] + (acc === '#' ? 1 : acc === 'b' ? -1 : 0);
  }
  function spell(abs) {
    const o = Math.floor(abs / 12), pc = ((abs % 12) + 12) % 12;
    return SPELL[pc] + (o > 0 ? "'".repeat(o) : ','.repeat(-o));
  }
  // rewrite each unaccidented note token d[',]* whose interval above `tonic` (e.g. '6,') is in map
  function remapDegrees(s, map, tonic) {
    if (!map || typeof s !== 'string') return s;
    const tm = /^([#b]?)([1-7])([',]*)$/.exec(tonic || '1');
    const t = tm ? absOf(tm[1], tm[2], tm[3]) : 0;
    return s.replace(/(^|[\s|+])([#b]?)([1-7])([',]*)(?=[_.:~*^v\/\\><)@&t\-+\s|]|$)/g, (m, pre, acc, d, marks) => {
      if (acc) return m;                         // keep explicit accidentals (清角、变宫 in 离间)
      const a = absOf('', d, marks);
      const rel = ((a - t) % 12 + 12) % 12;
      if (map[rel] === undefined) return m;
      return pre + spell(a + (map[rel] - rel));
    });
  }

  // ------------------------------------------------------------ the stings --
  // voices: name → [inst, oct, gain?, pan?]; kit: letter → [inst, art?]; sections: { A, G, X, N, M } with voice strings and k (drum tracks)
  const STINGS = {
    // ---- 开发 · 土地：徵调式，田园，上行的「生长」动机 5,-6,-1-2-3 ------------------------------
    'develop.land': {
      title: '开垦', key: 'C', bpm: 116, meter: 2, scale: '5, 6, 1 2 3', tonic: '5,',
      voices: { di: ['dizi', 1], zh: ['zheng', -1, 0.9, -0.3], sh: ['sheng', 0, 0.7], bl: ['bianzhong', 0, 0.8, 0.3], co: ['choirOo', -1, 0.7], bs: ['lowstr', -2, 0.8] },
      kit: { W: ['muyu'], D: ['dagu', 0], C: ['bo'], G: ['luo'] },
      A: { di: '!mp 5,_ 6,_ 1_ 2_ | 3_ 2_ 5~ |', zh: '5,_ 2_ 5_ 2_ | 1_ 5_ 1\' |', sh: '0:2 | !p 5,+2+5:2 |', bs: '5,:2 | 5,:2 |', k: { W: 'x...x.x. x...x...', D: '........ o.......' } },
      G: { di: '!mf 6_ 1\'_ 5:1~ |', zh: '5_ 6_ 1\'_ 2\'_ |', bl: '5:2 |', sh: '5,+2+5:2 |', bs: '5,:2 |', k: { C: 'X.......', D: 'X.......', W: '....x.x.' } },
      X: { di: '!f 1\'_ 2\'_ 3\'_ 5\'_ | 6\'_ 5\'_ 5\':1* |', zh: '5_ 1\'_ 2\'_ 3\'_ | 5\'@:2 |', bl: '5\':1 3\' | 5+2\':2 |', sh: '!mf 1+3+5:2 | 5,+2+5:2 |', co: '0:2 | !mf 5+2\':2 |', bs: '1,:2 | 5,:2 |', k: { D: 'X...x.x. X.......', C: '........ X.......', G: '........ x.......' } },
    },
    // ---- 开发 · 产业：商调式，铁砧般的切分（梆子打在拍上）----------------------------------------
    'develop.industry': {
      title: '冶铸', key: 'C', bpm: 126, meter: 2, scale: '2 3 5 6 1\'', tonic: '2',
      voices: { pp: ['pipa', 0], su: ['suona', 0, 0.85, 0.1], lo: ['lowstr', -2, 0.9], hn: ['horns', -1, 0.8, -0.2] },
      kit: { A: ['bangzi'], L: ['xiaoluo'], D: ['dagu', 0], T: ['tamtam'] },
      A: { pp: '!mf 2_ 2_ 5_ 2\'_ | 1\'_ 6_ 2:1 |', lo: '2,_ 0_ 2,_ 0_ | 2,_ 0_ 2,:1 |', k: { A: 'X...x.X. x.x.X...', L: '........ ......x.' } },
      G: { pp: '!f 5_ 1\'_ 2\':1* |', hn: '2+6:2 |', lo: '2,:2 |', k: { A: 'X.x.X.x.', D: 'X.......', L: '....x...' } },
      X: { su: '!f 2\'_ 1\'_ 6_ 5_ | 6_ 1\'_ 2\':1 |', pp: '2_ 5_ 6_ 1\'_ | 2+6+2\':2 |', hn: '!mf 2+6:2 | !f 2+6+2\':2 |', lo: '2,:2 | 2,:2 |', k: { D: 'X...X.x. X.......', A: 'x.x.x.x. X.......', T: '........ X.......' } },
    },
    // ---- 开发 · 町：宫调式，市声喧闹（扬琴碎音 + 木鱼）------------------------------------------
    'develop.town': {
      title: '兴市', key: 'C', bpm: 120, meter: 2, scale: '1 2 3 5 6', tonic: '1',
      voices: { yq: ['yangqin', 0], di: ['dizi', 1, 0.8, 0.2], ru: ['ruan', -1, 0.8, -0.25], sh: ['sheng', 0, 0.7], su: ['suona', 0, 0.8] },
      kit: { W: ['muyu'], L: ['xiaoluo'], C: ['bo'], D: ['tanggu', 0] },
      A: { yq: '!mf 1_ 3_ 5_ 3_ | 6_ 5_ 3_ 1_ |', di: '0:2 | 6_ 5_ 1\':1 |', ru: '1,_ 5,_ 1_ 5,_ | 1,_ 5,_ 1:1 |', k: { W: 'x.x.x.x. x.x.x...', D: 'x...x... x...x...' } },
      G: { di: '!f 2\'_ 3\'_ 1\':1 |', yq: '5_ 6_ 1\'_ 1\'_ |', sh: '1+3+5:2 |', k: { L: 'x.x.X...', C: '....X...' } },
      X: { su: '!f 5_ 6_ 1\'_ 2\'_ | 3\'_ 2\'_ 1\':1 |', yq: '1_ 3_ 5_ 1\'_ | 1+3+5+1\':2 |', di: '!f 1\'_ 3\'_ 5\'_ 3\'_ | 1\':2 |', sh: '1+3+5:2 | 1+3+5:2 |', k: { L: 'x.x.x.x. X.......', C: 'X....... X.......', D: 'X.x.X.x. X.......', W: 'x.x.x.x. ........' } },
    },
    // ---- 征兵：羽调式，募兵的鼓与号（号角先呼，唢呐 6,-3-6 应答）--------------------------------
    recruit: {
      title: '募兵', key: 'C', bpm: 132, meter: 2, scale: '6, 1 2 3 5', tonic: '6,',
      voices: { hn: ['horns', -1], su: ['suona', 0, 0.9, 0.1], tp: ['timpani', -2], ch: ['choir', -1, 0.8] },
      kit: { D: ['dagu', 0], t: ['tanggu', 0], C: ['bo'], G: ['luo'] },
      A: { hn: '!mf 6,+3:1 6,+3_ 6,+3_ | !f 2+6 3+6 |', su: '0:2 | 6,_ 3_ 6:1 |', tp: '6,_ 6,_ 6,_ 6,_ | 6,:1 6, |', k: { D: 'X...x.x. X.x.X...', t: '....o.o. ....rrrr' } },
      G: { su: '!f 3_ 6_ 6\':1~ |', hn: '6,+3+6:2 |', tp: '6,:2 |', k: { D: 'X.......', C: 'X.......', G: '....x...' } },
      X: { su: '!f 1\'_ 6_ 3_ 6_ | 1\'_ 2\'_ 3\':1 |', hn: '!f 3+6:1 5+1\' | !ff 6,+3+6:2 |', ch: '0:2 | !f 6,+3+6:2 |', tp: '6,_ 6,_ 6,_ 6,_ | 6,:2 |', k: { D: 'X.x.X.x. X.......', t: 'xxxxrrrr ........', C: '........ X.......', G: '........ X.......' } },
    },
    // ---- 训练：角调式，操练口令（二胡跳弓 3-3-5 / 3-6-5，钹打后半拍）-----------------------------
    train: {
      title: '操练', key: 'C', bpm: 132, meter: 2, scale: '3 5 6 1\' 2\'', tonic: '3',
      voices: { eh: ['erhu', 0], di: ['dizi', 1, 0.8, 0.2], hn: ['horns', -1, 0.8], bs: ['lowstr', -2, 0.9], ch: ['choir', -1, 0.75] },
      kit: { t: ['tanggu', 0], C: ['bo'], B: ['ban'], D: ['dagu', 0] },
      A: { eh: '!f 3_ 3_ 5 | 3_ 6_ 5 |', bs: '3,_ 0_ 3,_ 0_ | 3,_ 0_ 6,_ 0_ |', k: { t: 'x.x.x.x. x.x.x.x.', C: '..x...x. ..x...x.', B: 'x....... x.......' } },
      G: { eh: '1\'_ 6_ 3:1 |', di: '3\'_ 5\'_ 3\':1 |', hn: '3+6:2 |', k: { D: 'X...x...', C: 'X.......' } },
      X: { eh: '!ff 3_ 5_ 6_ 1\'_ | 2\'_ 1\'_ 3\':1 |', di: '!f 3\'_ 5\'_ 6\'_ 5\'_ | 3\':2 |', hn: '!f 3+6:2 | 3+6+3\':2 |', ch: '0:2 | !f 3+6:1 0 |', k: { D: 'X.x.X.x. X.......', t: 'rrrrrrrr X.......', C: 'X...X... X.......' } },
    },
    // ---- 搜索：羽调式的「寻访」（箫 + 琴），结果段各异；发现人才时转入宫调奏出「霸业」动机 -----------
    search: {
      title: '寻访', key: 'C', bpm: 108, meter: 2, scale: '6, 1 2 3 5', tonic: '6,', chance: true,
      voices: { xi: ['xiao', 0], qn: ['qin', -1, 0.9, -0.2], st: ['strings', -1, 0.7], bl: ['bianzhong', 0, 0.85, 0.25], yq: ['yangqin', 0, 0.85], sh: ['sheng', 0, 0.7], hn: ['horn', 0, 0.9], di: ['dizi', 1, 0.8] },
      kit: { W: ['muyu'], G: ['luo'], D: ['dagu', 0] },
      A: { xi: '!p 6,_ 1_ 3~ |', qn: '6,:1 3 |', st: '!pp 6,+3:2 |', k: { W: 'x.......' } },
      N: { yq: '3_ 5_ 6:1 |', bl: '0 6 |', k: { W: 'x.x.....' } },
      G: { yq: '3_ 5_ 6_ 1\'_ | 2\'_ 3\'_ 6\':1 |', bl: '6:1 3\' | 6+3\':2 |', sh: '0:2 | 6,+3+6:2 |' },
      X: { hn: '!f 5,. 1_ | 2 5 | 5:2 |', di: '0:2 | 0 3\'_ 5\'_ | 1\':2 |', bl: '1+5:2 | 2+5:2 | 1+5+1\':2 |', st: '!mf 1,+5,:2 | 2,+6,:2 | 1,+5,+3:2 |', k: { G: 'X....... ........ X.......', D: '........ ....o.x. X.......' } },
      M: { xi: '2_ 1_ 6,:1\\ |', qn: '6,:2 |', st: '!pp 6,+3:2 |' },
    },
    // ---- 登用：宫调式的迎宾（琴与二胡对答）；大成时号角与合唱奏「霸业」动机 -----------------------
    hire: {
      title: '求贤', key: 'C', bpm: 112, meter: 2, scale: '1 2 3 5 6', tonic: '1', chance: true,
      voices: { qn: ['qin', -1, 0.9, -0.2], eh: ['erhu', 0], sh: ['sheng', 0, 0.7], hn: ['horns', -1, 0.85], ch: ['choir', -1, 0.8], bl: ['bianzhong', 0, 0.8, 0.25] },
      kit: { W: ['muyu'], G: ['luo'], D: ['dagu', 0] },
      A: { eh: '!mp 3 5 |', qn: '1_ 5_ 1\'_ 5_ |', k: { W: 'x.......' } },
      N: { eh: '6_ 5_ 1\':1 |', sh: '1+5:2 |' },
      G: { eh: '6_ 1\'_ 2\'_ 3\'_ | 2\'_ 1\'_ 1\':1 |', sh: '1+3+5:2 | 1+3+5:2 |', bl: '0:2 | 1\':2 |', qn: '1_ 5_ 1\'_ 2\'_ | 1\':2 |' },
      X: { hn: '!f 5,. 1_ | 2 5 | 1+5+1\':2 |', ch: '!mf 1+5:2 | 2+5:2 | !f 1+5+1\':2 |', bl: '1+5:2 | 5+2\':2 | 1+5+1\':2 |', eh: '0:2 | 0 3\'_ 5\'_ | 1\':2 |', k: { G: 'X....... ........ X.......', D: 'X....... ....x.x. X.......' } },
      M: { eh: '!mp 3_ 2_ 6,:1\\ |', qn: '6,:2 |' },
    },
    // ---- 移动：商调式，行军步伐（阮的走句 + 木鱼脚步）--------------------------------------------
    move: {
      title: '移驻', key: 'C', bpm: 116, meter: 2, scale: '2 3 5 6 1\'', tonic: '2',
      voices: { ru: ['ruan', -1], pz: ['pizz', -1, 0.9], di: ['dizi', 1, 0.8, 0.2], hn: ['horns', -1, 0.85] },
      kit: { W: ['muyu'], t: ['tanggu', 0], C: ['bo'], D: ['dagu', 0] },
      A: { ru: '2_ 3_ 5_ 6_ | 5_ 3_ 2:1 |', pz: '2,_ 0_ 5,_ 0_ | 2,_ 0_ 2,:1 |', di: '0:2 | 6_ 5_ 2\':1 |', k: { W: 'x.x.x.x. x.x.x.x.', t: 'x...x... x...x...' } },
      G: { di: '3\'_ 5\'_ 2\':1 |', ru: '5_ 6_ 1\'_ 2\'_ |', k: { t: 'x.x.x.x.', C: '....X...' } },
      X: { hn: '!f 2+6 3+6 | 5+1\' 2+6+2\' |', di: '!f 2\'_ 3\'_ 5\'_ 6\'_ | 5\'_ 3\'_ 2\':1 |', ru: '2_ 5_ 2\'_ 5_ | 2\':2 |', k: { t: 'X.x.X.x. X.x.X...', C: '........ X.......', D: 'X....... X.......' } },
    },
    // ---- 输送：徵调式 3 拍子，车轮与牛蹄（木鱼 + 马蹄）---------------------------------------------
    transport: {
      title: '转输', key: 'C', bpm: 168, meter: 3, scale: '5, 6, 1 2 3', tonic: '5,',
      voices: { ru: ['ruan', -1], sh: ['sheng', 0, 0.7], di: ['dizi', 1, 0.8, 0.2], hn: ['horns', -1, 0.85], bs: ['lowstr', -2, 0.8] },
      kit: { W: ['muyu'], H: ['hoof'], C: ['bo'], D: ['dagu', 0], G: ['luo'] },
      A: { ru: '5,:2 6, | 1:2 5, |', sh: '!p 5,+2:3 | 5,+2:3 |', bs: '5,:3 | 5,:3 |', k: { W: 'x...x.x...x. x...x.x...x.', H: 'x.....x..... x.....x.....' } },
      G: { di: '3_ 2_ 1_ 6,_ 5,:1 |', sh: '5,+2+5:3 |', k: { W: 'x...x.x...x.', C: 'X...........' } },
      X: { di: '!f 1_ 2_ 3:2 | 5_ 3_ 5:2 |', hn: '!f 5,+2:3 | 5,+2+5:3 |', ru: '5,_ 1_ 2_ 3_ 5:1 | 5:3 |', k: { D: 'X.....x..... X...........', W: 'x...x.x...x. x...........', G: '............ X...........' } },
    },
    // ---- 外交 · 同盟：宫调式的礼乐（编钟 + 琴）；应答声部由「对方」的地域乐器演奏 ------------------
    ally: {
      title: '会盟', key: 'C', bpm: 112, meter: 2, scale: '1 2 3 5 6', tonic: '1', chance: true, answer: ['an'],
      voices: { bl: ['bianzhong', 0], qn: ['qin', -1, 0.9, -0.2], sh: ['sheng', 0, 0.7], an: ['dizi', 1, 0.85, 0.25], st: ['strings', -1, 0.7], ch: ['choirOo', -1, 0.75] },
      kit: { G: ['luo'], D: ['dagu', 0] },
      A: { bl: '!mf 1 5 |', qn: '1,_ 5,_ 1_ 5,_ |' },
      N: { an: '3_ 5_ 1\':1 |', sh: '1+5:2 |' },
      G: { an: '3_ 5_ 6_ 5_ | 6_ 5_ 1\':1 |', bl: '0:2 | 5+1\':2 |', st: '1,+5,:2 | 1,+5,+3:2 |' },
      X: { bl: '!f 1 3 | 5 6 | 5+1\':2 |', an: '5_ 6_ 1\'_ 2\'_ | 3\'_ 2\'_ 1\'_ 2\'_ | 1\':2 |', ch: '!mf 1+5:2 | 2+6:2 | 1+5+3\':2 |', st: '1,+5,:2 | 2,+6,:2 | 1,+5,+3:2 |', k: { G: '........ ........ X.......', D: 'X....... ........ X.......' } },
      M: { qn: '3,_ 2,_ 1,:1 |', sh: '!pp 6,+3:2 |' },
    },
    // ---- 外交 · 离间：清角 4 与变宫 7 的阴影，拨弦与木鱼窃窃私语 ------------------------------------
    discord: {
      title: '反间', key: 'C', bpm: 104, meter: 2, scale: '6, 7, 1 2 3 4 5', tonic: '6,', chance: true,
      voices: { pz: ['pizz', 0], xi: ['xiao', 0, 0.8], ls: ['lowstr', -2, 0.9], sb: ['stab', -1, 0.85] },
      kit: { W: ['muyu'], K: ['bangzi'], C: ['bo'], T: ['tamtam'], D: ['dagu', 0] },
      A: { pz: '6,_ 0_ 7,_ 0_ |', xi: '!pp 3_ 4_ 3:1~ |', ls: '!pp 6,:2* |', k: { W: 'x...x...' } },
      N: { pz: '1_ 0_ #4_ 0_ |', ls: '6,:2 |', k: { K: 'X.......' } },
      G: { sb: '!f 6,+#4+3\':1 0 | 0:2 |', ls: '6,:2* | 6,:2 |', xi: '0:2 | 3_ 4_ 3:1 |', k: { K: 'X....... ........', C: 'X....... ........' } },
      X: { sb: '!f 6,+#4+3\':1 0 | !ff 6,+7,+#4+3\':2 |', ls: '!< 6,:2* | !ff 6,:2 |', xi: '3\'_ 4\'_ 3\'_ 7_ | 6:2\\ |', k: { T: '........ X.......', D: 'X.....x. X.......' } },
      M: { pz: '6,_ 0_ 3,:1 |', xi: '7_ 6_ 4_ 3_ |', k: { W: 'x.x.....' } },
    },
    // ---- 外交 · 拉拢：羽调式的劝说转入宫调（二胡 + 琵琶）；献城时号角与锣 ---------------------------
    persuade: {
      title: '说降', key: 'C', bpm: 104, meter: 2, scale: '6, 1 2 3 5', tonic: '6,', chance: true,
      voices: { eh: ['erhu', 0], pp: ['pipa', 0, 0.85, -0.2], hn: ['horns', -1, 0.85], sh: ['sheng', 0, 0.7] },
      kit: { G: ['luo'], D: ['dagu', 0] },
      A: { eh: '!mp 6,_ 1_ 2_ 3_ |', pp: '6,:2 |' },
      N: { eh: '5_ 6_ 1\':1 |', sh: '1+5:2 |' },
      G: { eh: '5_ 6_ 1\'_ 2\'_ | 3\'_ 2\'_ 1\':1 |', pp: '1_ 5_ 1\'_ 5_ | 1+5+1\':2 |', sh: '0:2 | 1+5:2 |' },
      X: { hn: '!f 1+5:2 | 1+5+1\':2 |', eh: '5_ 6_ 1\'_ 2\'_ | 3\'_ 2\'_ 1\':1 |', pp: '1_ 5_ 1\'_ 5_ | 1+5+1\':2 |', k: { G: '........ X.......', D: 'X....... X.......' } },
      M: { eh: '3_ 2_ 6,:1\\ |', pp: '6,,:2 |' },
    },
    // ---- 出征：羽调式的「霸业」动机（6,. 2_ 3 6 = 霸业 5,. 1_ 2 5 的小调形态），唢呐与号角 ------------
    attack: {
      title: '出师', key: 'C', bpm: 126, meter: 2, scale: '6, 1 2 3 5', tonic: '6,',
      voices: { su: ['suona', 0], hn: ['horns', -1], tp: ['timpani', -2], ch: ['choir', -1, 0.8] },
      kit: { D: ['dagu', 0], T: ['tamtam'], C: ['bo'], t: ['tanggu', 0], G: ['luo'] },
      A: { su: '!f 6,. 2_ | 3 6 |', hn: '6,+3:2 | 2+6 3+6 |', tp: '6,_ 6,_ 6,_ 6,_ | 6,:1 6, |', k: { D: 'X.....x. X...X...', t: '....o.o. ....xxxx' } },
      G: { su: '6_ 1\'_ 6:1~ |', hn: '6,+3+6:2 |', k: { D: 'X.......', C: 'X.......', G: '....x...' } },
      X: { su: '!ff 6. 1\'_ | 2\' 3\'~ |', hn: '!f 3+6:2 | !ff 6,+3+6:2 |', ch: '!f 6,+3+6:2 | 6,+3+6:2 |', tp: '6,_ 6,_ 6,_ 6,_ | 6,:2 |', k: { T: 'X....... ........', D: 'X.x.X.x. X.......', C: '........ X.......' } },
    },
    // ---- 赏赐：宫调式下行的「赐予」（扬琴 1'-6-5-3），编钟点缀 ----------------------------------------
    reward: {
      title: '恩赏', key: 'C', bpm: 112, meter: 2, scale: '1 2 3 5 6', tonic: '1',
      voices: { yq: ['yangqin', 0], bl: ['bianzhong', 1, 0.75, 0.3], sh: ['sheng', 0, 0.7], st: ['strings', -1, 0.7], co: ['choirOo', -1, 0.7], di: ['dizi', 1, 0.8] },
      kit: { L: ['xiaoluo'], C: ['bo'], W: ['muyu'] },
      A: { yq: '1\'_ 6_ 5_ 3_ | 2_ 3_ 1:1 |', bl: '1\':1 0 | 5:1 0 |', sh: '0:2 | 1+5:2 |', k: { W: 'x....... x.......' } },
      G: { di: '3_ 5_ 1\':1 |', bl: '1+5:2 |', st: '1,+5,+3:2 |' },
      X: { co: '!mf 1+5:2 | 1+5+3\':2 |', st: '!mf 6,+3:2 | 1,+5,+3:2 |', di: '5_ 6_ 1\'_ 2\'_ | 3\'_ 2\'_ 1\':1 |', yq: '1_ 3_ 5_ 1\'_ | 1+3+5+1\':2 |', k: { C: '........ X.......', L: 'x.x.x.x. ........' } },
    },
    // ---- 交易：商调式的讨价还价（琵琶问、二胡答，梆子与拍板如算筹）-------------------------------------
    trade: {
      title: '市易', key: 'C', bpm: 124, meter: 2, scale: '2 3 5 6 1\'', tonic: '2',
      voices: { pp: ['pipa', 0, 1, -0.2], eh: ['erhu', 0, 0.9, 0.2], ru: ['ruan', -1, 0.8], hn: ['horns', -1, 0.8] },
      kit: { K: ['bangzi'], B: ['ban'], D: ['dagu', 0] },
      A: { pp: '2_ 5_ 2\'_ 0_ | 0:2 |', eh: '0:2 | 1\'_ 6_ 2:1 |', ru: '2,_ 0_ 2,_ 0_ | 5,_ 0_ 2,:1 |', k: { K: 'x...x... x.x.x...', B: '....x... ......x.' } },
      G: { pp: '5_ 6_ 2\':1 |', k: { B: 'x.x.x.x.' } },
      X: { hn: '!f 2+6 5+1\' | 2+6+2\':2 |', pp: '2_ 3_ 5_ 6_ | 2+6+2\':2 |', eh: '!f 6_ 1\'_ 2\'_ 3\'_ | 2\':2 |', k: { K: 'x.x.x.x. X.......', D: 'X....... X.......' } },
    },
    // ---- 任命：宫调式的庄重（圆号独奏 + 编钟），第二小节末一记「盖印」的大鼓 --------------------------
    appoint: {
      title: '授印', key: 'C', bpm: 108, meter: 2, scale: '1 2 3 5 6', tonic: '1',
      voices: { hn: ['horn', 0], bl: ['bianzhong', 0, 0.85, 0.25], tp: ['timpani', -2], sh: ['sheng', 0, 0.7], ch: ['choir', -1, 0.8] },
      kit: { D: ['dagu', 1], T: ['tamtam'] },
      A: { hn: '!mf 1 3 | 2_ 6,_ 1 |', bl: '1+5:2 | 0 1\' |', tp: '!pp 1,_ 1,_ 1,_ 1,_ | 1,:1 0 |', k: { D: '........ ....X...' } },
      G: { bl: '5+1\':2 |', sh: '1+3+5:2 |', hn: '3_ 2_ 1:1 |' },
      X: { bl: '5+1\':2 |', sh: '1+3+5:2 |', hn: '3_ 2_ 1:1 |', ch: '!f 1+5+1\':2 |', k: { T: 'X.......' } },
    },
    // ---- 市场购入（ITEMS.md §5.5 的揭示画面用；按稀有度分档）---------------------------------------
    market: {
      title: '购宝', key: 'C', bpm: 112, meter: 2, scale: '1 2 3 5 6', tonic: '1', chance: true,
      voices: { pp: ['pipa', 0], yq: ['yangqin', 0], bl: ['bianzhong', 0, 0.85], st: ['strings', -1, 0.7], ch: ['choir', -1, 0.8], hn: ['horns', -1, 0.85] },
      kit: { T: ['tamtam'], G: ['luo'], D: ['dagu', 0] },
      A: { pp: '1_ 3_ 5_ 1\'_ |' },
      N: { yq: '5_ 3_ 1:1 |' },
      G: { bl: '1\' 5 | 1+5+1\':2 |', st: '1,+5,:2 | 1,+5,+3:2 |' },
      X: { ch: '!mf 1+5:2 | 2+6:2 | 1+5+1\':2 |', hn: '!f 5,. 1_ | 2 5 | 1+5+1\':2 |', st: '1,+5,:2 | 2,+6,:2 | 1,+5,+3:2 |', k: { T: 'X....... ........ ........', D: '........ ....x.x. X.......', G: '........ ........ X.......' } },
    },
    // ---- 授官（TITLES.md）：宫调式上行 1-3-5-6（「晋升」），笙与编钟 --------------------------------
    title: {
      title: '册封', key: 'C', bpm: 112, meter: 2, scale: '1 2 3 5 6', tonic: '1',
      voices: { sh: ['sheng', 0, 0.8], bl: ['bianzhong', 0], hn: ['horns', -1, 0.85], ch: ['choir', -1, 0.8], qn: ['qin', -1, 0.85] },
      kit: { T: ['tamtam'], D: ['dagu', 0] },
      A: { sh: '!mp 1+5:2 | 2+6:2 |', bl: '1 3 | 5 6 |', qn: '1,_ 5,_ 1_ 3_ | 2_ 6,_ 2:1 |' },
      G: { bl: '1\':2 |', sh: '1+3+5:2 |', hn: '1+5:2 |' },
      X: { bl: '1\':2 |', sh: '1+3+5:2 |', hn: '!f 1+5:2 |', ch: '!f 1+5+1\':2 |', k: { T: 'X.......', D: 'X.......' } },
    },
    // ---- 秋收（七月月末，DOMESTIC-FX §9.1）：徵调式 3 拍子的丰收舞 -----------------------------------
    harvest: {
      title: '秋成', key: 'C', bpm: 168, meter: 3, scale: '5, 6, 1 2 3', tonic: '5,', chance: true, event: true,
      voices: { di: ['dizi', 1], sh: ['sheng', 0, 0.7], yq: ['yangqin', 0, 0.9], su: ['suona', 0, 0.85], bs: ['lowstr', -2, 0.8] },
      kit: { D: ['dagu', 0], C: ['bo'], L: ['xiaoluo'], W: ['muyu'], G: ['luo'] },
      A: { di: '5,_ 6,_ 1:2 | 2_ 3_ 5:2 |', yq: '5,_ 1_ 2_ 3_ 5:1 | 3_ 2_ 1_ 6,_ 5,:1 |', sh: '!p 5,+2:3 | 1+5:3 |', bs: '5,:3 | 1:3 |', k: { D: 'X.....x..... X.....x.....', W: 'x.x.x.x.x.x. x.x.x.x.x.x.' } },
      N: { di: '3_ 2_ 5,:2 |', sh: '5,+2+5:3 |', k: { C: 'X...........' } },
      G: { di: '6_ 5_ 3:2 | 2_ 3_ 5:2 |', yq: '5_ 6_ 1\'_ 2\'_ 3\':1 | 5\':3 |', sh: '!mf 5,+2+5:3 | 5,+2+5:3 |', k: { L: 'x...x...x... X...........', D: 'X.....X..... X...........' } },
      X: { su: '!f 1\'_ 2\'_ 3\':2 | 5\'_ 3\'_ 5\':2 |', di: '6_ 5_ 3:2 | 2_ 3_ 5:2 |', yq: '5_ 6_ 1\'_ 2\'_ 3\':1 | 5\':3 |', sh: '!mf 5,+2+5:3 | 5,+2+5:3 |', k: { L: 'x.x.x.x.x.x. X...........', D: 'X.x.X.x.X.x. X...........', C: 'X........... X...........', G: '............ X...........' } },
      M: { di: '3_ 2_ 6,:2\\ |', sh: '!pp 6,+3:3 |' },
    },
    // ---- 城池升阶（CITY-VIEW §4.4 的庆典；只有大成一档）---------------------------------------------
    stageUp: {
      title: '升格', key: 'C', bpm: 132, meter: 2, scale: '1 2 3 5 6', tonic: '1', only: 'great',
      voices: { su: ['suona', 0], hn: ['horns', -1], bl: ['bianzhong', 0, 0.8] },
      kit: { D: ['dagu', 0], C: ['bo'], G: ['luo'] },
      A: { su: '!f 1_ 2_ 3_ 5_ | 6_ 5_ 3_ 5_ |', hn: '1+5:2 | 2+6:2 |', k: { D: 'X.x.X.x. X.x.X.x.', C: 'X....... ........' } },
      X: { su: '1\':2 |', hn: '1+5+1\':2 |', bl: '1+5+1\':2 |', k: { D: 'X.......', C: 'X.......', G: 'X.......' } },
    },
    // ---- 月初（新的一月）：一声编钟，可选 ---------------------------------------------------------------
    month: {
      title: '朔日', key: 'C', bpm: 96, meter: 2, scale: '1 2 3 5 6', tonic: '1', only: 'normal',
      voices: { bl: ['bianzhong', 0, 0.7], sh: ['sheng', 0, 0.5] },
      kit: {},
      A: { bl: '5 1\' |', sh: '!pp 1+5:2 |' },
    },
    // ================= v4 addendum (DOMESTIC-FX §5.18–§5.28): ENGAGEMENT's commands and moments =================
    // ---- 营建：宫调式，夯土与锤声（阮的「起屋」动机 1-1-5,-1，梆子如锤），落成时唢呐与锣 ---------------
    build: {
      title: '营建', key: 'C', bpm: 120, meter: 2, scale: '1 2 3 5 6', tonic: '1',
      voices: { ru: ['ruan', -1], di: ['dizi', 1, 0.8, 0.2], sh: ['sheng', 0, 0.7], su: ['suona', 0, 0.85], hn: ['horns', -1, 0.85], bs: ['lowstr', -2, 0.8] },
      kit: { K: ['bangzi'], W: ['muyu'], D: ['dagu', 0], G: ['luo'] },
      A: { ru: '!mf 1_ 1_ 5,_ 1_ | 2_ 3_ 5:1 |', bs: '1,:2 | 5,:2 |', k: { K: 'x.x.x... x.x.x...', W: '....x... ....x...' } },
      G: { di: '!f 6_ 5_ 1\':1 |', sh: '1+3+5:2 |', k: { D: 'X.......' } },
      X: { su: '!f 1\'_ 6_ 5_ 6_ | 1\'_ 2\'_ 1\':1 |', hn: '!mf 1+5:2 | !f 1+5+1\':2 |', bs: '1,:2 | 1,:2 |', k: { D: 'X...x.x. X.......', G: '........ X.......', K: 'x.x.x.x. ........' } },
    },
    // ---- 通商：商调式 3 拍子，驼铃与蹄声（琵琶 2-3-5-6 的长短步）------------------------------------
    caravan: {
      title: '通商', key: 'C', bpm: 162, meter: 3, scale: '2 3 5 6 1\'', tonic: '2',
      voices: { pp: ['pipa', 0], ru: ['ruan', -1, 0.85, -0.2], di: ['dizi', 1, 0.8, 0.2], hn: ['horns', -1, 0.85], bs: ['lowstr', -2, 0.8] },
      kit: { H: ['hoof'], W: ['muyu'], C: ['bo'], D: ['dagu', 0], G: ['luo'] },
      A: { pp: '!mf 2:2 3 | 5_ 6_ 5:2 |', ru: '2,:2 5, | 2,:3 |', bs: '2,:3 | 2,:3 |', k: { H: 'x.....x..... x.....x.....', W: '....x.....x. ....x.....x.' } },
      G: { di: '!f 6_ 1\'_ 2\':2 |', ru: '2_ 5_ 6_ 1\'_ 2\':1 |', k: { C: 'X...........' } },
      X: { hn: '!f 2+6:3 | 2+6+2\':3 |', di: '!f 2\'_ 3\'_ 5\':2 | 6\'_ 5\'_ 2\':2 |', pp: '2_ 5_ 6_ 5_ 2\':1 | 2+6+2\':3 |', bs: '2,:3 | 2,:3 |', k: { D: 'X.....x..... X...........', G: '............ X...........', H: 'x...x...x... ............' } },
    },
    // ---- 探索：羽调式的远行（箫 6,-3-2-1 下行如山路），发现古物时号角与锣 ------------------------------
    explore: {
      title: '探索', key: 'C', bpm: 100, meter: 2, scale: '6, 1 2 3 5', tonic: '6,', chance: true,
      voices: { xi: ['xiao', 0], qn: ['qin', -1, 0.9, -0.2], st: ['strings', -1, 0.7], bl: ['bianzhong', 0, 0.85, 0.25], hn: ['horn', 0, 0.9], di: ['dizi', 1, 0.8] },
      kit: { W: ['muyu'], G: ['luo'], D: ['dagu', 0], T: ['tamtam'] },
      A: { xi: '!p 6,_ 3_ 2_ 1_ |', qn: '6,:2 |', st: '!pp 6,+3:2 |', k: { W: 'x...x...' } },
      N: { bl: '3 6 |', qn: '6,_ 1_ 3:1 |' },
      G: { di: '3\'_ 2\'_ 6:1 | 1\'_ 2\'_ 3\':1 |', bl: '6:1 3\' | 6+3\':2 |', st: '6,+3:2 | 1+3+6:2 |' },
      X: { hn: '!f 6,. 3_ | 6:2 |', di: '0:2 | 3\'_ 5\'_ 6\':1 |', bl: '6+3\':2 | 6+3\'+6\':2 |', st: '!mf 6,+3:2 | 6,+3+6:2 |', k: { T: 'X....... ........', D: '....x.x. X.......', G: '........ X.......' } },
      M: { xi: '2_ 1_ 6,:1 |', qn: '6,:2 |' },
    },
    // ---- 外交 · 赠礼：宫调式，扬琴捧出的礼盒 5-6-1'-6 ------------------------------------------------------
    gift: {
      title: '赠礼', key: 'C', bpm: 112, meter: 2, scale: '1 2 3 5 6', tonic: '1',
      voices: { yq: ['yangqin', 0], bl: ['bianzhong', 0, 0.8, 0.3], sh: ['sheng', 0, 0.7], eh: ['erhu', 0, 0.85, -0.2], st: ['strings', -1, 0.7] },
      kit: { L: ['xiaoluo'], W: ['muyu'], C: ['bo'] },
      A: { yq: '!mf 5_ 6_ 1\'_ 6_ | 5_ 3_ 5:1 |', bl: '0:2 | 1\':1 0 |', k: { W: 'x....... x.......' } },
      G: { eh: '6_ 5_ 1\':1 |', sh: '1+5:2 |' },
      X: { eh: '!mf 3\'_ 2\'_ 1\'_ 6_ | 5_ 6_ 1\':1 |', bl: '1+5:2 | 1+5+1\':2 |', st: '1,+5,:2 | 1,+5,+3:2 |', k: { C: '........ X.......', L: 'x.x.x.x. ........' } },
    },
    // ---- 外交 · 联姻：宫调式的婚乐（二胡 3-5-6），应答声部由对方家族的乐器演奏 ----------------------------
    marriage: {
      title: '联姻', key: 'C', bpm: 104, meter: 2, scale: '1 2 3 5 6', tonic: '1', chance: true, answer: ['an'],
      voices: { eh: ['erhu', 0], sh: ['sheng', 0, 0.75], bl: ['bianzhong', 0, 0.8, 0.25], an: ['dizi', 1, 0.85, 0.25], ch: ['choirOo', -1, 0.75], st: ['strings', -1, 0.7] },
      kit: { G: ['luo'], D: ['dagu', 0], C: ['bo'] },
      A: { eh: '!mp 3_ 5_ 6 |', sh: '1+5:2 |' },
      N: { an: '5_ 6_ 1\':1 |', bl: '1+5:2 |' },
      G: { an: '1\'_ 2\'_ 3\'_ 5\'_ | 3\'_ 2\'_ 1\':1 |', bl: '1+5:2 | 3+1\':2 |', st: '1,+5,:2 | 1,+5,+3:2 |' },
      X: { an: '!f 5_ 6_ 1\'_ 2\'_ | 3\'_ 2\'_ 1\':1 |', ch: '!mf 1+5:2 | 1+5+3\':2 |', bl: '1 3 | 1+5+1\':2 |', st: '1,+5,:2 | 1,+5,+3:2 |', k: { G: '........ X.......', D: 'X....... X.......', C: '........ X.......' } },
      M: { eh: '3_ 2_ 1:1 |', sh: '!pp 6,+3:2 |' },
    },
    // ---- 外交 · 纳贡 / 索贡：商调式，琵琶 2-2-1-6, 的进献与定音鼓（索贡被拒为 miss）---------------------------
    tribute: {
      title: '贡赋', key: 'C', bpm: 108, meter: 2, scale: '2 3 5 6 1\'', tonic: '2', chance: true,
      voices: { pp: ['pipa', 0], hn: ['horns', -1, 0.85], tp: ['timpani', -2], bl: ['bianzhong', 0, 0.8], sh: ['sheng', 0, 0.7] },
      kit: { D: ['dagu', 0], C: ['bo'], G: ['luo'] },
      A: { pp: '!mf 2_ 2_ 1_ 6,_ |', tp: '2,_ 2,_ 2,:1 |', k: { D: 'X...x...' } },
      N: { hn: '2+6:2 |', bl: '0 2\' |' },
      G: { hn: '2+6 5+1\' | 2+6+2\':2 |', pp: '2_ 5_ 6_ 1\'_ | 2\':2 |', k: { D: 'X....... X.......' } },
      X: { hn: '!f 2+6:2 | !ff 2+6+2\':2 |', bl: '2\':1 6 | 2+6+2\':2 |', tp: '2,_ 2,_ 2,_ 2,_ | 2,:2 |', pp: '5_ 6_ 1\'_ 2\'_ | 2+6+2\':2 |', k: { D: 'X.x.X.x. X.......', G: '........ X.......', C: '........ X.......' } },
      M: { pp: '1_ 6,_ 2,:1 |', sh: '!pp 2+6:2 |' },
    },
    // ---- 外交 · 质子：羽调式的离别（箫 6,-1-2-1，低音弦），归来时二胡上行 --------------------------------------
    hostage: {
      title: '质子', key: 'C', bpm: 108, meter: 2, scale: '6, 1 2 3 5', tonic: '6,',
      voices: { xi: ['xiao', 0], ls: ['lowstr', -2, 0.85], qn: ['qin', -1, 0.85, -0.2], eh: ['erhu', 0, 0.85], st: ['strings', -1, 0.7], bl: ['bianzhong', 0, 0.8] },
      kit: { W: ['muyu'], G: ['luo'] },
      A: { xi: '!p 6,:1 1_ 2_ | 1_ 6,_ 6,:1 |', ls: '!pp 6,:2 | 3,:2 |', k: { W: '....x... ....x...' } },
      G: { eh: '3_ 5_ 6:1 |', qn: '6,+3:2 |' },
      X: { eh: '!mf 6_ 1\'_ 2\'_ 3\'_ | 2\'_ 1\'_ 6:1 |', st: '6,+3:2 | 6,+3+6:2 |', bl: '0:2 | 6+3\':2 |', k: { G: '........ x.......' } },
    },
    // ---- 外交 · 停战：宫调式的息兵（琴 5,-1-2-1，箫应答），成议时圆号一声 -----------------------------------------
    truce: {
      title: '停战', key: 'C', bpm: 104, meter: 2, scale: '1 2 3 5 6', tonic: '1', chance: true,
      voices: { qn: ['qin', -1, 0.9], sh: ['sheng', 0, 0.75], xi: ['xiao', 0, 0.8, 0.2], hn: ['horn', 0, 0.85], bl: ['bianzhong', 0, 0.8], st: ['strings', -1, 0.7] },
      kit: { G: ['luo'], W: ['muyu'] },
      A: { qn: '!mp 5,_ 1_ 2_ 1_ |', sh: '!pp 1+5:2 |' },
      N: { xi: '3_ 2_ 1:1 |', sh: '1+5:2 |' },
      G: { xi: '3_ 5_ 6:1 | 5_ 3_ 1:1 |', st: '1,+5,:2 | 1,+5,+3:2 |' },
      X: { hn: '!mf 1 5 | 1\':2 |', bl: '1+5:2 | 1+5+1\':2 |', st: '1,+5,:2 | 1,+5,+3:2 |', xi: '0:2 | 3\'_ 2\'_ 1\':1 |', k: { G: '........ X.......' } },
      M: { qn: '2_ 1_ 6,:1 |', sh: '!pp 6,+3:2 |' },
    },
    // ---- 外交 · 通商协定：商调式，扬琴 2-5-6-5 与算筹般的梆子、拍板 ---------------------------------------------
    tradepact: {
      title: '互市', key: 'C', bpm: 120, meter: 2, scale: '2 3 5 6 1\'', tonic: '2', chance: true,
      voices: { yq: ['yangqin', 0], pp: ['pipa', 0, 0.9, -0.2], eh: ['erhu', 0, 0.85, 0.2], hn: ['horns', -1, 0.8] },
      kit: { K: ['bangzi'], B: ['ban'], C: ['bo'], D: ['dagu', 0] },
      A: { yq: '!mf 2_ 5_ 6_ 5_ |', k: { K: 'x...x.x.', B: '......x.' } },
      N: { pp: '6_ 5_ 2\':1 |', k: { B: 'x.......' } },
      G: { eh: '2\'_ 1\'_ 6_ 5_ | 6_ 1\'_ 2\':1 |', pp: '2_ 6_ 2\'_ 6_ | 2+6+2\':2 |', k: { B: 'x.x.x.x. X.......' } },
      X: { hn: '!f 2+6:2 | 2+6+2\':2 |', eh: '!f 5_ 6_ 1\'_ 2\'_ | 3\'_ 2\'_ 2\':1 |', yq: '2_ 5_ 6_ 2\'_ | 2+6+2\':2 |', k: { K: 'x.x.x.x. X.......', D: 'X....... X.......', C: '........ X.......' } },
      M: { yq: '5_ 3_ 2:1 |', k: { K: 'x.......' } },
    },
    // ---- 归附：宫调式的受降与迎城（唢呐 1-5-1'-6，号角与合唱；只有大成一档）---------------------------------------
    submit: {
      title: '归附', key: 'C', bpm: 112, meter: 2, scale: '1 2 3 5 6', tonic: '1', only: 'great',
      voices: { su: ['suona', 0], hn: ['horns', -1], ch: ['choir', -1, 0.8], bl: ['bianzhong', 0, 0.8] },
      kit: { D: ['dagu', 0], C: ['bo'], G: ['luo'], T: ['tamtam'] },
      A: { su: '!f 1_ 5_ 1\'_ 6_ | 5_ 6_ 1\':1 |', hn: '1+5:2 | 1+5:2 |', k: { D: 'X...x.x. X...x.x.' } },
      X: { su: '2\'_ 1\'_ 6_ 5_ | 1\':2 |', hn: '!f 2+6:2 | !ff 1+5+1\':2 |', ch: '!f 1+5:2 | 1+5+1\':2 |', bl: '1+5:2 | 1+5+1\':2 |', k: { T: 'X....... ........', G: '........ X.......', C: '........ X.......' } },
    },
    // ---- 国策完成（时刻）：宫调式的编钟 1'-5-3-5，「功成」一锤 -----------------------------------------------------
    mission: {
      title: '功成', key: 'C', bpm: 116, meter: 2, scale: '1 2 3 5 6', tonic: '1',
      voices: { bl: ['bianzhong', 0], di: ['dizi', 1, 0.8, 0.2], sh: ['sheng', 0, 0.7], co: ['choirOo', -1, 0.7], st: ['strings', -1, 0.7] },
      kit: { W: ['muyu'], C: ['bo'], G: ['luo'] },
      A: { bl: '!mf 1\' 5 | 3 5 |', sh: '1+5:2 | 1+3+5:2 |' },
      G: { di: '3_ 5_ 1\':1 |', st: '1,+5,+3:2 |', k: { C: 'X.......' } },
      X: { di: '!f 5_ 6_ 1\'_ 2\'_ | 3\'_ 2\'_ 1\':1 |', co: '!mf 1+5:2 | 1+5+3\':2 |', bl: '1\':1 5 | 1+5+1\':2 |', st: '1,+5,:2 | 1,+5,+3:2 |', k: { G: '........ X.......', C: '........ X.......' } },
    },
    // ---- 节庆（时刻）：徵调式 3 拍子的舞曲（笛 3-5-6 起舞）；12 个文化家族由 §8.3 的变换配器（从简 = normal，盛大 = great）------
    festival: {
      title: '节庆', key: 'C', bpm: 162, meter: 3, scale: '5, 6, 1 2 3', tonic: '5,', event: true,
      voices: { di: ['dizi', 1], yq: ['yangqin', 0, 0.9], sh: ['sheng', 0, 0.7], su: ['suona', 0, 0.85], bs: ['lowstr', -2, 0.8] },
      kit: { D: ['dagu', 0], C: ['bo'], L: ['xiaoluo'], W: ['muyu'], G: ['luo'] },
      A: { di: '!mf 3_ 5_ 6:2 | 1\'_ 6_ 5:2 |', yq: '5,_ 1_ 2_ 3_ 5:1 | 6_ 5_ 3_ 2_ 1:1 |', bs: '5,:3 | 1:3 |', k: { D: 'X.....x..... X.....x.....', L: '....x.....x. ....x.....x.' } },
      G: { di: '6_ 1\'_ 2\':2 |', sh: '5,+2+5:3 |', k: { C: 'X...........' } },
      X: { su: '!f 5_ 6_ 1\':2 | 2\'_ 3\'_ 5\':2 |', yq: '5_ 6_ 1\'_ 2\'_ 3\':1 | 5\':3 |', sh: '!mf 5,+2+5:3 | 5,+2+5:3 |', k: { D: 'X.x.X.x.X.x. X...........', G: '............ X...........', C: '............ X...........' } },
    },
    // ---- 文会（时刻）：宫调式的清雅（琴 2-1-6,-1，箫应答），第三 / 第二 / 第一名 = normal / good / great ----------------
    wenhui: {
      title: '文会', key: 'C', bpm: 108, meter: 2, scale: '1 2 3 5 6', tonic: '1',
      voices: { qn: ['qin', -1, 0.9, -0.2], xi: ['xiao', 0, 0.85, 0.2], bl: ['bianzhong', 0, 0.8], sh: ['sheng', 0, 0.7], ch: ['choirOo', -1, 0.75] },
      kit: { W: ['muyu'], G: ['luo'] },
      A: { qn: '!mp 2_ 1_ 6,_ 1_ | 2:2 |', xi: '0:2 | 5_ 3_ 2:1 |', k: { W: 'x....... x.......' } },
      G: { xi: '3_ 5_ 1\':1 |', bl: '1+5:2 |' },
      X: { xi: '!mf 5_ 6_ 1\'_ 2\'_ | 3\'_ 2\'_ 1\':1 |', bl: '1 5 | 1+5+1\':2 |', ch: '!mf 1+5:2 | 1+5+3\':2 |', sh: '1+5:2 | 1+3+5:2 |', k: { G: '........ X.......' } },
    },
  };


  // ------------------------------------------------------------ forms per tier --
  function forms(S) {
    if (typeof S === 'string') S = STINGS[S];
    if (!S) return {};
    if (S.only === 'great') return { great: ['A', 'X'] };
    if (S.only === 'normal') return { normal: ['A'] };
    if (S.chance) {
      const f = { normal: ['A', 'N'], good: ['A', 'G'], great: ['A', 'X'] };
      if (S.M) f.miss = ['A', 'M'];
      if (!S.N) f.normal = ['A', 'G'];          // e.g. persuade has no plain success
      return f;
    }
    const f = { normal: ['A'], good: ['A', 'G'], great: ['A', 'X'] };
    if (S.M) f.miss = ['A', 'M'];
    return f;
  }

  // 有音高的打击乐在鼓谱轨上需要 note（否则引擎没有音高 → NaN；同 music-suites.js）
  const PITCHED_KIT = { kenong: 1, kempul: 1, gongageng: 1, dayan: 1, saron: 1, gender: 1, bonang: 1, bianzhong: 1, timpani: 1 };
  const FAMILIES = Object.freeze(['hua', 'han3', 'wa', 'steppe', 'oasis', 'indic', 'persia', 'arabia', 'nile', 'roman', 'north', 'nanhai']);
  // 18 个文化代号 → 12 个家族（CITY-VIEW §3.1）
  const CULTURE_FAMILY = Object.freeze({
    han: 'hua', nanman: 'hua', korea: 'han3', wa: 'wa', steppe: 'steppe', sarmatian: 'steppe', tarim: 'oasis',
    kushan: 'indic', india: 'indic', persia: 'persia', arab: 'arabia', moor: 'arabia', africa: 'nile', roman: 'roman',
    celt: 'north', german: 'north', seasia: 'nanhai', yi: 'nanhai',
  });
  const familyOf = c => (FAMILIES.indexOf(c) >= 0 ? c : CULTURE_FAMILY[c] || 'hua');

  // → { key: piece } for one sting, one family（应答声部 answer 用 answerFamily 的乐器）
  function build(id, family, answerFamily) {
    const S = STINGS[id];
    if (!S) return {};
    const fam = family || 'hua';
    const instMap = FAMILY_INST[fam] || {};
    const ansMap = FAMILY_INST[answerFamily || fam] || {};
    const deg = FAMILY_DEG[fam];
    const voices = {};
    for (const [v, a] of Object.entries(S.voices)) {
      const role = ROLE[a[0]];
      const isAns = (S.answer || []).includes(v);
      const inst = (isAns ? ansMap[role] : instMap[role]) || a[0];
      voices[v] = { inst, oct: a[1], gain: a[2] === undefined ? 1 : a[2], pan: a[3] || 0 };
    }
    const kit = {};
    for (const [k, a] of Object.entries(S.kit)) {
      const inst = instMap[ROLE[a[0]]] || a[0];
      const e = a[1] !== undefined && inst === a[0] ? { inst, art: a[1] } : { inst };
      if (PITCHED_KIT[inst]) e.note = S.tonic || '1';
      kit[k] = e;
    }
    const pats = {}, sections = {};
    for (const sec of ['A', 'N', 'G', 'X', 'M']) {
      if (!S[sec]) continue;
      const o = {};
      for (const [v, s] of Object.entries(S[sec])) if (v !== 'k') o[v] = remapDegrees(s, deg, S.tonic);
      if (S[sec].k && Object.keys(S[sec].k).length) { pats['p' + sec] = S[sec].k; o.dr = 'p' + sec; }
      sections[sec] = o;
    }
    const out = {};
    const suffix = fam === 'hua' ? '' : '@' + fam;
    const ans = answerFamily && answerFamily !== fam && (S.answer || []).length ? '&' + answerFamily : '';
    for (const [tierName, form] of Object.entries(forms(S))) {
      const key = 'sting:' + id + (tierName === 'normal' ? '' : ':' + tierName) + suffix + ans;
      out[key] = {
        title: S.title + (tierName === 'normal' ? '' : '·' + tierName), key: S.key, bpm: S.bpm, meter: S.meter,
        scale: remapDegrees(S.scale, deg, S.tonic), tonic: S.tonic, loop: false, gain: 0.85, voices, kit, pats, sections, form,
        _sting: { id, tier: tierName, family: fam, answer: answerFamily || null },
      };
      if (ans) out[key]._derived = true;
    }
    return out;
  }

  // ------------------------------------------------------------ registration --
  const IDS = Object.freeze(Object.keys(STINGS));
  const builtFam = new Set();   // 'id@fam' 已登记
  let nKeys = 0;
  function Mu() { return SG.Music && typeof SG.Music.add === 'function' ? SG.Music : null; }
  function ensure(id, family, answerFamily) {
    const M = Mu();
    if (!M || !STINGS[id]) return false;
    const fam = familyOf(family || 'hua');
    const tag = id + '@' + fam + (answerFamily ? '&' + answerFamily : '');
    if (builtFam.has(tag)) return true;
    const pieces = build(id, fam, answerFamily && answerFamily !== fam ? answerFamily : null);
    for (const [k, P] of Object.entries(pieces)) { M.add(k, P); nKeys++; }
    try { if (SG.Reg && SG.Reg.stings && !answerFamily && fam === 'hua' && !SG.Reg.stings.has(id)) SG.Reg.stings.def(id, { id, title: STINGS[id].title, forms: forms(STINGS[id]) }); } catch (e) { /* 忽略 */ }
    builtFam.add(tag);
    return true;
  }
  function registerAll() {
    if (!Mu()) return 0;
    const t0 = Date.now();
    for (const id of IDS) for (const fam of FAMILIES) ensure(id, fam);
    MusicStings.registerMs = Date.now() - t0;
    return nKeys;
  }
  const TIERS = { normal: '', good: ':good', great: ':great', miss: ':miss' };
  function key(id, tier, family, answerFamily) {
    const S = STINGS[id];
    if (!S) return null;
    const fam = familyOf(family || 'hua');
    const f = forms(S);
    let t = tier && f[tier] ? tier : f.normal ? 'normal' : Object.keys(f)[0];
    const ans = answerFamily && answerFamily !== fam && (S.answer || []).length ? answerFamily : null;
    ensure(id, fam, ans);
    return 'sting:' + id + (TIERS[t] !== undefined ? TIERS[t] : ':' + t) + (fam === 'hua' ? '' : '@' + fam) + (ans ? '&' + ans : '');
  }
  // 快速档：只奏尾段（normal / miss 的 A 节换成它的 N / M；没有尾段时奏 A）
  function tagKey(id, tier, family) {
    const M = Mu(), S = STINGS[id];
    if (!M || !S) return null;
    const base = key(id, tier, family);
    const P = M.get(base);
    if (!P) return null;
    const fam = familyOf(family || 'hua');
    const tk = 'sting:' + id + '~tag' + (P._sting ? TIERS[P._sting.tier] || '' : '') + (fam === 'hua' ? '' : '@' + fam);
    if (M.get(tk)) return tk;
    const form = P.form.length > 1 ? [P.form[P.form.length - 1]] : P.form.slice();
    const Q = Object.assign({}, P, { form, title: P.title + '·尾', _derived: true, _base: base });
    M.add(tk, Q);
    return tk;
  }
  // 按 bpm 与节拍从记谱推出各节长度（不编译；与 SG.Music.duration 一致：一小节 = meter 拍）
  function barsOf(sec) {
    let n = 0;
    for (const [v, s] of Object.entries(sec || {})) {
      if (v === 'k') { for (const p of Object.values(s)) n = Math.max(n, String(p).split(/\s+/).filter(Boolean).length); continue; }
      if (typeof s !== 'string') continue;
      n = Math.max(n, s.split('|').filter(x => x.trim()).length);
    }
    return n;
  }
  function sections(k) {
    const M = Mu();
    const P = M ? M.get(k) : null;
    const st = P && P._sting ? P._sting : null;
    const S = st ? STINGS[st.id] : null;
    if (!P || !S) return null;
    const bar = (60 / S.bpm) * S.meter;
    const out = { form: P.form.slice(), A: 0, tag: 0, total: 0 };
    for (const n of P.form) {
      const d = barsOf(S[n]) * bar;
      if (n === 'A') out.A += d; else out.tag += d;
      out.total += d;
    }
    // 编译后的精确长度（有引擎时；与上面的估算一致，tests/music-stings.js 断言）
    try { const d = M.duration && M.duration(k); if (d && d.total > 0) out.total = d.total; } catch (e) { /* 忽略 */ }
    return out;
  }

  const MusicStings = {
    ids: IDS, FAMILIES, CULTURE_FAMILY, familyOf, STINGS, ROLE, FAMILY_INST, FAMILY_DEG, remapDegrees, forms, build,
    ensure, registerAll, key, tagKey, sections,
    get keyCount() { return nKeys; },
    registerMs: 0,
  };
  SG.MusicStings = MusicStings;
  // 汉地（hua）当场全部登记（≈ 3 ms）；其余 11 个家族在浏览器里按空闲分片登记（每片 ≤ 6 ms，不卡开机），
  // 用到时（key() / ensure()）当场补上；Node（测试）一次登记全部 1 284 个键
  if (typeof document === 'undefined' || typeof setTimeout !== 'function') registerAll();
  else {
    for (const id of IDS) ensure(id, 'hua');
    const todo = [];
    for (const fam of FAMILIES) if (fam !== 'hua') for (const id of IDS) todo.push([id, fam]);
    const ric = W.requestIdleCallback ? (fn => W.requestIdleCallback(fn, { timeout: 4000 })) : (fn => setTimeout(fn, 60));
    const slice = () => {
      const t0 = Date.now();
      while (todo.length && Date.now() - t0 < 6) { const [id, fam] = todo.shift(); ensure(id, fam); }
      if (todo.length) ric(slice);
    };
    ric(slice);
  }
})();

;
/* ==== js/voice-data.js ==== */
'use strict';
/* ==========================================================================
   人声数据 · SG.VoiceData（AUDIO-V4 乙部 §B2–§B10）—— 由 tools/voice-build/gen-voice-data.js 从
   design-v4/audio/voice-lines.js 生成，切勿手改（改台词改那里，再运行生成器与 tools/voice-build/ 的配音流程）。
     CONFIG        玩家可改的默认值（DESIGN-V4 §20 Q13：语音频率默认「精简」、雇来的外族武将保留自己的语言……）——唯一的一处
     RULES         混音与限流的数字（§B10.2 闪避 0.5 / 60 ms / 400 ms，§B10.3 同时人声上限、冷却……）
     LINGUA        26 种语言：置信度 A / B / C、注音路线、声库（m / f / mBattle / saka）、字幕文字 script、回退链 fb、语音包 packs
     FACTION_LINGUA / CULTURE_LINGUA / SAKA_VOICE   谁说什么语言（§B3）
     CUES          123 条台词编号：说话人 who（gen / ruler / target / herald / merchant）、优先级 pri、中文 zh、释义 en、
                   回退 fb（'~x' = 程序化喊叫）、读法 del（command / shout / sigh，§B4.3）、scene、court（大殿混响）、cd（冷却秒）
     LINES         lingua → cue → [变体]（'~kind' = 程序化喊叫，§B5）
     PROFILES      传令官 / 商人（非武将的说话人）   RULER_TAG   君主的尊号插入语   SIGNATURE   42 位手写乐章君主的名句
   ========================================================================== */
(function () {
  const SG = (typeof window !== 'undefined' ? window : globalThis).SG = (typeof window !== 'undefined' ? window : globalThis).SG || {};
  SG.VoiceData = {
  version: 1,
  CONFIG: {"frequency":"essential","essentialKeepsCommands":false,"language":"native","hiredKeepLanguage":true,"subtitles":"both","musicStyle":"suite","readAloud":false,"volumes":{"master":100,"music":100,"sfx":100,"voice":100}},
  RULES: {"maxVoices":{"strategy":1,"battle":2,"duel":2},"pri1Gap":1.2,"pri2QueueMax":0.6,"preemptFade":0.08,"shellGap":6,"duckLevel":0.5,"duckAttack":0.06,"duckRelease":0.4,"voiceBus":0.9,"hallSend":0.18,"decodeWaitMs":120,"cacheBytes":6291456,"cryCacheBytes":524288,"bubbleExtra":0.8,"fanfareGap":3,"monthStartEvery":3,"sessionBytes":1572864,"sessionForeignPacks":4,"foreignPackBytes":335544.32,"foreignPackSoftBytes":153600},
  LINGUA: {
    "zh": {"name":"汉语","conf":"A","route":"pinyin","voices":{"m":"kokoro-multi-lang-v1_0#zm_yunjian","m2":"kokoro-multi-lang-v1_0#zm_yunxi","y":"vits-piper-zh_CN-chaowen-medium","f":"kokoro-multi-lang-v1_0#zf_xiaoyi"},"script":"cjk","fb":[],"packs":["zh-m","zh-f"]},
    "ja": {"name":"倭语","conf":"A","route":"openjtalk","voices":{"m":"kokoro-multi-lang-v1_0#jm_kumo","f":"kokoro-multi-lang-v1_0#jf_alpha"},"script":"cjk","fb":["zh"],"packs":["ja-m","ja-f"]},
    "ko": {"name":"韩语","conf":"A","route":"espeak:ko","voices":{"f":"vits-mimic3-ko_KO-kss_low","m":null},"script":"kore","fb":["zh"],"packs":["ko-f"],"gap":"无可用男声；KSS 数据为 CC BY-NC-SA"},
    "vi": {"name":"扶南语（越语代）","conf":"A","route":"espeak:vi","voices":{"f":"vits-piper-vi_VN-vais1000-medium","m":null},"script":"latn","fb":["zh"],"packs":["vi-f"],"gap":"无男声"},
    "ms": {"name":"占语（马来语代）","conf":"A","route":"espeak:id","voices":{"f":"vits-piper-id_ID-news_tts-medium","m":null},"script":"latn","fb":["zh"],"packs":["ms-f"],"gap":"无男声"},
    "mn": {"name":"鲜卑语（蒙古语代）","conf":"A","route":"espeak:mn","voices":{"m":"vits-piper-kk_KZ-issai-high"},"script":"cyrl","fb":["kk","zh"],"packs":["mn-m"],"gap":"借哈萨克语声库读蒙古语音素，可懂度未验证"},
    "kk": {"name":"匈奴语（突厥语代）","conf":"A","route":"espeak:kk","voices":{"m":"vits-piper-kk_KZ-issai-high","m2":"vits-piper-kk_KZ-iseke-x_low"},"script":"cyrl","fb":["mn","zh"],"packs":["kk-m"]},
    "pra": {"name":"犍陀罗俗语","conf":"B","route":"espeak:hi","voices":{"m":"vits-piper-ur_PK-fasih-medium","saka":"vits-piper-fa_IR-amir-medium","f":null},"script":"deva","fb":["sa"],"packs":["pra-m","pra-saka"],"gap":"女声只有 NC 许可（hi priyamvada）"},
    "sa": {"name":"梵语","conf":"B","route":"espeak:hi","voices":{"m":"vits-piper-ur_PK-fasih-medium","f":null},"script":"deva","fb":["pra"],"packs":["sa-m"]},
    "txb": {"name":"吐火罗语","conf":"C","route":"ipa","voices":{"m":"vits-piper-kk_KZ-issai-high"},"script":"latn","fb":["pra"],"packs":["txb-m"]},
    "xbc": {"name":"大夏语","conf":"C","route":"ipa","voices":{"m":"vits-piper-fa_IR-reza_ibrahim-medium"},"script":"latn","fb":["pra"],"packs":["xbc-m"]},
    "ta": {"name":"泰米尔语","conf":"A","route":"espeak:ta","voices":{"m":"vits-piper-ml_IN-arjun-medium","f":"vits-piper-ml_IN-meera-medium"},"script":"taml","fb":["si"],"packs":["ta-m","ta-f"]},
    "si": {"name":"僧伽罗语","conf":"A","route":"espeak:si","voices":{"m":"vits-piper-ml_IN-arjun-medium"},"script":"sinh","fb":["ta"],"packs":["si-m"]},
    "fa": {"name":"波斯语","conf":"A","route":"espeak:fa","voices":{"m":"vits-piper-fa_IR-amir-medium","m2":"vits-piper-fa_IR-reza_ibrahim-medium"},"script":"arab","fb":["ar"],"packs":["fa-m"]},
    "syc": {"name":"阿拉米语","conf":"B","route":"ipa","voices":{"m":"vits-piper-ar_JO-kareem-medium"},"script":"latn","fb":["ar"],"packs":["syc-m"]},
    "ka": {"name":"格鲁吉亚语","conf":"A","route":"espeak:ka","voices":{"f":"vits-piper-ka_GE-natia-medium","m":null},"script":"geor","fb":["fa"],"packs":["ka-f"],"gap":"无男声"},
    "ar": {"name":"阿拉伯语","conf":"A","route":"espeak:ar","voices":{"m":"vits-piper-ar_JO-kareem-medium"},"script":"arab","fb":["syc"],"packs":["ar-m"]},
    "gez": {"name":"吉兹语","conf":"B","route":"espeak:am","voices":{"m":"vits-piper-ar_JO-kareem-medium"},"script":"ethi","fb":["ar"],"packs":["gez-m"]},
    "xmr": {"name":"麦罗埃语","conf":"C","route":"ipa","voices":{"m":"vits-piper-sw_CD-lanfrica-medium"},"script":"latn","fb":["gez"],"packs":["xmr-m"]},
    "ber": {"name":"柏柏尔语","conf":"C","route":"ipa","voices":{"m":"vits-piper-ar_JO-kareem-medium"},"script":"latn","fb":["ar"],"packs":["ber-m"]},
    "la": {"name":"拉丁语","conf":"B","route":"espeak:la","voices":{"m":"vits-piper-it_IT-riccardo-x_low","f":"vits-piper-it_IT-paola-medium"},"script":"latn","fb":["grc"],"packs":["la-m","la-f"]},
    "grc": {"name":"希腊语","conf":"B","route":"espeak:grc","voices":{"m":"vits-piper-it_IT-riccardo-x_low","f":"vits-piper-it_IT-paola-medium"},"script":"grek","fb":["la"],"packs":["grc-m","grc-f"]},
    "os": {"name":"萨尔马提亚语（奥塞梯语代）","conf":"C","route":"ipa","voices":{"m":"vits-piper-kk_KZ-issai-high"},"script":"cyrl","fb":["kk"],"packs":["os-m"]},
    "got": {"name":"哥特语","conf":"B","route":"espeak:is","voices":{"m":"vits-piper-de_DE-thorsten_emotional-medium#neutral","mBattle":"vits-piper-de_DE-thorsten_emotional-medium#angry"},"script":"latn","fb":["la"],"packs":["got-m","got-mBattle"]},
    "cy": {"name":"布立吞语（威尔士语代）","conf":"A","route":"espeak:cy","voices":{"m":"vits-piper-cy_GB-bu_tts-medium#4","f":"vits-piper-cy_GB-bu_tts-medium#0"},"script":"latn","fb":["ga"],"packs":["cy-m","cy-f"]},
    "ga": {"name":"盖尔语（爱尔兰语代）","conf":"A","route":"espeak:ga","voices":{"m":"vits-piper-cy_GB-bu_tts-medium#4","f":"vits-piper-cy_GB-bu_tts-medium#0"},"script":"latn","fb":["cy"],"packs":["ga-m","ga-f"]},
  },
  FACTION_LINGUA: {"dong":"zh","yuanshao":"zh","cao":"zh","liubei":"zh","sunjian":"zh","yuanshu":"zh","gongsun":"zh","liubiao":"zh","liuyan":"zh","mateng":"zh","taoqian":"zh","kongrong":"zh","hanfu":"zh","zhanglu":"zh","zhangyang":"zh","liuyao":"zh","lukang":"zh","menghuo":"zh","gongsundu":"zh","shixie":"zh","zhufu":"zh","goguryeo":"ko","buyeo":"ko","baekje":"ko","silla":"ko","gaya":"ko","yamatai":"ja","kuna":"ja","xianbei":"mn","dongxianbei":"mn","wuhuan":"mn","tuoba":"mn","xiongnu":"kk","kroraina":"pra","khotan":"pra","kashgar":"pra","jushi":"txb","linyi":"ms","funan":"vi","kushan":"xbc","kshatrapa":"sa","paratarajas":"pra","satavahana":"pra","chola":"ta","pandya":"ta","chera":"ta","lanka":"si","parthia":"fa","persis":"fa","iberia":"ka","adiabene":"syc","elymais":"syc","hatra":"syc","osroene":"syc","characene":"syc","saba":"ar","himyar":"ar","hadramawt":"ar","kinda":"ar","aksum":"gez","kush":"xmr","baquates":"ber","roma":"la","bosporus":"grc","iazyges":"os","caledonia":"cy","eriu":"ga","marcomanni":"got","goths":"got","vandals":"got"},
  CULTURE_LINGUA: {"han":"zh","nanman":"zh","korea":"ko","wa":"ja","steppe":"mn","sarmatian":"os","tarim":"pra","kushan":"xbc","india":"pra","persia":"fa","arab":"ar","moor":"ber","africa":"gez","roman":"la","celt":"cy","german":"got","seasia":"ms","yi":"ms"},
  SAKA_VOICE: {"khotan":1,"kashgar":1},
  CORE: ["ack","work","recruit","train","search","move","attack","great","miss","charge","retreat","crit","special","victory","defeat","duel","allyYes","allyNo","grant","thanks"],
  EXT_IDS: ["cmd.develop.start","cmd.develop.great","cmd.industry.start","cmd.industry.great","cmd.town.start","cmd.town.great","cmd.recruit.great","cmd.train.great","cmd.search.start","cmd.move.start","cmd.transport.start","cmd.attack.start","cmd.build.start","build.done","cmd.caravan.start","caravan.return","cmd.explore.start","exped.find","cmd.gift.start","cmd.marriage.start","cmd.truce.start","cmd.tradepact.start","mission.done","tourney.open","tourney.award","tourney.win"],
  CUES: {
    "ack": {"who":"gen","pri":1,"zh":["遵命！","末将领命！","交给我吧！"],"en":"As you command!","del":"command","core":1,"cd":1.5},
    "work": {"who":"gen","pri":1,"zh":["这就去办！","即刻动身！"],"en":"On it at once!","del":"command","core":1},
    "recruit": {"who":"gen","pri":1,"zh":["招募义勇！"],"en":"Raise volunteers!","del":"command","core":1},
    "train": {"who":"gen","pri":1,"zh":["操练！","列阵！"],"en":"Drill!","del":"command","core":1},
    "search": {"who":"gen","pri":1,"zh":["出城寻访。"],"en":"I'll go and seek them out.","del":"command","core":1},
    "move": {"who":"gen","pri":1,"zh":["出发！","开拔！"],"en":"Move out!","del":"command","core":1},
    "attack": {"who":"ruler","pri":2,"zh":["全军出击！","出征！"],"en":"All forces, attack!","del":"shout","core":1,"scene":"battle","court":1},
    "great": {"who":"gen","pri":2,"zh":["大功告成！","幸不辱命！"],"en":"Splendidly done!","del":"command","core":1},
    "miss": {"who":"gen","pri":1,"zh":["惭愧……"],"en":"Forgive me…","del":"sigh","core":1},
    "charge": {"who":"gen","pri":2,"zh":["冲啊！","杀！","随我冲锋！"],"en":"Charge!","del":"shout","core":1,"scene":"battle"},
    "retreat": {"who":"gen","pri":2,"zh":["撤退！"],"en":"Fall back!","del":"shout","core":1,"scene":"battle"},
    "crit": {"who":"gen","pri":2,"zh":["看招！","着！"],"en":"Take this!","del":"shout","core":1,"scene":"battle"},
    "special": {"who":"gen","pri":3,"zh":["接我绝技！"],"en":"Behold my art!","del":"shout","core":1,"scene":"battle"},
    "victory": {"who":"gen","pri":3,"zh":["我军大胜！","胜了！"],"en":"Victory is ours!","del":"shout","core":1,"scene":"battle"},
    "defeat": {"who":"gen","pri":3,"zh":["可恶……"],"en":"Curses…","del":"sigh","core":1},
    "duel": {"who":"gen","pri":3,"zh":["谁敢与我一战！"],"en":"Who dares face me?","del":"shout","core":1,"scene":"battle"},
    "allyYes": {"who":"ruler","pri":2,"zh":["愿结盟好。"],"en":"Let us be allies.","del":"command","core":1,"court":1},
    "allyNo": {"who":"ruler","pri":2,"zh":["休想！"],"en":"Never!","del":"command","core":1,"court":1},
    "grant": {"who":"ruler","pri":2,"zh":["封赏于你！"],"en":"I reward you with rank!","del":"command","core":1,"court":1},
    "thanks": {"who":"gen","pri":2,"zh":["谢主公隆恩！"],"en":"Thank you, my lord!","del":"command","core":1},
    "cmd.develop.start": {"who":"gen","pri":1,"zh":["开垦良田！"],"en":"Break new fields!","del":"command","fb":"work"},
    "cmd.develop.great": {"who":"gen","pri":2,"zh":["五谷丰登！"],"en":"A bumper harvest!","del":"command","fb":"great"},
    "cmd.industry.start": {"who":"gen","pri":1,"zh":["起炉鼓铸！"],"en":"Fire the furnaces!","del":"command","fb":"work"},
    "cmd.industry.great": {"who":"gen","pri":2,"zh":["百炼成钢！"],"en":"Steel of a hundred foldings!","del":"command","fb":"great"},
    "cmd.town.start": {"who":"gen","pri":1,"zh":["修缮闾里！"],"en":"Mend the wards!","del":"command","fb":"work"},
    "cmd.town.great": {"who":"gen","pri":2,"zh":["市井繁华！"],"en":"The markets are thriving!","del":"command","fb":"great"},
    "cmd.recruit.start": {"who":"gen","pri":1,"zh":["招募义勇！"],"en":"Raise volunteers!","del":"command","fb":"recruit"},
    "cmd.recruit.great": {"who":"gen","pri":2,"zh":["万众归心！"],"en":"Thousands flock to us!","del":"command","fb":"great"},
    "cmd.train.start": {"who":"gen","pri":1,"zh":["操练！"],"en":"Drill!","del":"command","fb":"train"},
    "cmd.train.great": {"who":"gen","pri":2,"zh":["百战之师！"],"en":"An army of a hundred battles!","del":"command","fb":"great"},
    "cmd.search.start": {"who":"gen","pri":1,"zh":["出城寻访。"],"en":"Off to seek talent.","del":"command","fb":"search"},
    "cmd.search.none": {"who":"gen","pri":1,"zh":["一无所获……"],"en":"Nothing found…","del":"sigh","fb":"miss"},
    "cmd.search.talent": {"who":"target","pri":2,"zh":["何人扰我清梦？"],"en":"Who disturbs my dreams?","del":"command","fb":"ack"},
    "cmd.hire.ask": {"who":"gen","pri":1,"zh":["先生可愿助我一臂之力？"],"en":"Will you lend us your strength?","del":"command","fb":"ack"},
    "cmd.hire.yes": {"who":"target","pri":2,"zh":["愿效犬马之劳！"],"en":"I will serve you with all I have!","del":"command","fb":"thanks"},
    "cmd.hire.no": {"who":"target","pri":1,"zh":["恕难从命。"],"en":"I must decline.","del":"sigh","fb":"allyNo"},
    "cmd.move.start": {"who":"gen","pri":1,"zh":["移驻！"],"en":"Redeploy!","del":"command","fb":"move"},
    "cmd.transport.start": {"who":"gen","pri":1,"zh":["押运粮草！"],"en":"Escort the supplies!","del":"command","fb":"work"},
    "cmd.ally.yes": {"who":"target","pri":2,"zh":["愿结盟好。"],"en":"Let us be allies.","del":"command","fb":"allyYes","court":1},
    "cmd.ally.no": {"who":"target","pri":2,"zh":["休想！"],"en":"Never!","del":"command","fb":"allyNo","court":1},
    "cmd.discord.ok": {"who":"gen","pri":2,"zh":["离间之计已成。"],"en":"The seeds of discord are sown.","del":"command","fb":"great"},
    "cmd.persuade.yes": {"who":"target","pri":2,"zh":["愿效犬马之劳！"],"en":"I will serve you!","del":"command","fb":"thanks"},
    "cmd.attack.start": {"who":"ruler","pri":2,"zh":["出征！"],"en":"To war!","del":"shout","fb":"attack","scene":"battle","court":1},
    "cmd.reward.thanks": {"who":"gen","pri":1,"zh":["谢主公赏赐！"],"en":"Thank you for the gift, my lord!","del":"command","fb":"thanks"},
    "cmd.trade.start": {"who":"gen","pri":1,"zh":["买卖公道！"],"en":"A fair price!","del":"command","fb":"work"},
    "cmd.appoint.yes": {"who":"gen","pri":2,"zh":["定不负所托！"],"en":"I will not fail your trust!","del":"command","fb":"thanks"},
    "cmd.market.buy": {"who":"gen","pri":1,"zh":["好兵器！"],"en":"A fine weapon!","del":"command","fb":"great"},
    "cmd.endMonth": {"who":"ruler","pri":1,"zh":["今月之事已毕。","传令各城，依计行事。"],"en":"This month's work is done.","del":"command","fb":"ack","court":1,"cd":20},
    "ui.generalOpen": {"who":"gen","pri":1,"zh":["主公有何吩咐？","末将在！"],"en":"What are your orders, my lord?","del":"command","fb":"ack","cd":20,"shell":1},
    "news.succession": {"who":"ruler","pri":3,"zh":["先主之志，吾当继之！"],"en":"I shall carry on my predecessor's cause!","del":"command","fb":"victory","court":1},
    "title.grant": {"who":"ruler","pri":2,"zh":["封赏于你！","加官进爵！"],"en":"I raise you in rank!","del":"command","fb":"grant","court":1},
    "title.accept": {"who":"gen","pri":2,"zh":["谢主公隆恩！"],"en":"Thank you for your grace!","del":"command","fb":"thanks"},
    "title.promote": {"who":"gen","pri":2,"zh":["更上一层楼！"],"en":"Higher still!","del":"command","fb":"great"},
    "title.revoke": {"who":"gen","pri":2,"zh":["臣……遵命。"],"en":"I… obey.","del":"sigh","fb":"miss"},
    "title.passedOver": {"who":"gen","pri":1,"zh":["哼……"],"en":"Hmph…","del":"command","fb":"~grumble"},
    "title.rankUp": {"who":"ruler","pri":3,"zh":["威加四海！"],"en":"Our might spans the four seas!","del":"command","fb":"victory","court":1},
    "item.epic": {"who":"gen","pri":2,"zh":["好一件宝物！"],"en":"What a treasure!","del":"command","fb":"great"},
    "item.legendary": {"who":"gen","pri":3,"zh":["神兵在手，天下无敌！"],"en":"With this divine weapon, none can stand against me!","del":"command","fb":"special"},
    "tourney.enter": {"who":"gen","pri":2,"zh":["天下英雄，尽在此地！"],"en":"All the heroes under heaven are here!","del":"command","fb":"duel"},
    "tourney.win": {"who":"gen","pri":3,"zh":["天下第一！"],"en":"First under heaven!","del":"shout","fb":"victory","scene":"battle"},
    "bat.select": {"who":"gen","pri":1,"zh":["在！","何事？","请下令！"],"en":"Here!","del":"command","fb":"ack","scene":"battle","cd":2.5},
    "bat.move": {"who":"gen","pri":1,"zh":["前进！","跟上！"],"en":"Advance!","del":"command","fb":"move","scene":"battle","cd":3},
    "bat.attack": {"who":"gen","pri":1,"zh":["攻击！","杀过去！"],"en":"Attack!","del":"command","fb":"charge","scene":"battle","cd":3},
    "bat.tactic": {"who":"gen","pri":2,"zh":["看我妙计！","中我计了！"],"en":"Fall to my stratagem!","del":"shout","fb":"special","scene":"battle"},
    "bat.tacticFail": {"who":"gen","pri":1,"zh":["计策被识破了……"],"en":"They saw through it…","del":"sigh","fb":"miss","scene":"battle"},
    "bat.fire": {"who":"gen","pri":2,"zh":["火攻！"],"en":"Fire attack!","del":"shout","fb":"bat.tactic","scene":"battle"},
    "bat.enemyRuler": {"who":"gen","pri":2,"zh":["敌军主将在此！"],"en":"The enemy's lord is here!","del":"shout","fb":"charge","scene":"battle"},
    "bat.reinforce": {"who":"gen","pri":2,"zh":["援军到了！"],"en":"Reinforcements!","del":"shout","fb":"great","scene":"battle"},
    "bat.lowMorale": {"who":"gen","pri":1,"zh":["士气低落……"],"en":"Morale is failing…","del":"sigh","fb":"miss","scene":"battle"},
    "bat.rout": {"who":"gen","pri":2,"zh":["我军败了……"],"en":"We are routed…","del":"sigh","fb":"defeat","scene":"battle"},
    "bat.captured": {"who":"gen","pri":3,"zh":["我……被俘了。"],"en":"I am… taken.","del":"sigh","fb":"defeat","scene":"battle"},
    "bat.cityTaken": {"who":"gen","pri":3,"zh":["城池已破！"],"en":"The city has fallen!","del":"shout","fb":"victory","scene":"battle"},
    "bat.hurt": {"who":"gen","pri":1,"zh":["呃！"],"en":"(pain)","del":"command","fb":"~hurt","scene":"battle"},
    "clash.crit": {"who":"gen","pri":2,"zh":["看招！"],"en":"Take this!","del":"shout","fb":"crit","scene":"battle"},
    "duel.accept": {"who":"target","pri":3,"zh":["来得好！"],"en":"Come on, then!","del":"shout","fb":"duel","scene":"battle"},
    "duel.refuse": {"who":"target","pri":2,"zh":["不与匹夫斗！"],"en":"I do not fight common brutes!","del":"shout","fb":"allyNo","scene":"battle"},
    "duel.win": {"who":"gen","pri":3,"zh":["胜负已分！"],"en":"It is decided!","del":"shout","fb":"victory","scene":"battle"},
    "duel.lose": {"who":"gen","pri":3,"zh":["我输了……"],"en":"I am beaten…","del":"sigh","fb":"defeat","scene":"battle"},
    "duel.parry": {"who":"gen","pri":2,"zh":["看破！"],"en":"Seen through!","del":"shout","fb":"crit","scene":"battle"},
    "duel.guardcrush": {"who":"gen","pri":2,"zh":["破！"],"en":"Break!","del":"shout","fb":"crit","scene":"battle"},
    "duel.finisher": {"who":"gen","pri":3,"zh":["到此为止！"],"en":"This ends now!","del":"shout","fb":"special","scene":"battle"},
    "duel.crit": {"who":"gen","pri":2,"zh":["着！"],"en":"Hit!","del":"shout","fb":"crit","scene":"battle"},
    "tourney.open": {"who":"ruler","pri":3,"zh":["群雄毕至，比武开始！"],"en":"The heroes are gathered: let the contest begin!","del":"command","fb":"attack","court":1},
    "tourney.award": {"who":"ruler","pri":3,"zh":["天下第一，实至名归！"],"en":"First under heaven, and well deserved!","del":"command","fb":"grant","court":1},
    "tourney.lose": {"who":"gen","pri":1,"zh":["技不如人……"],"en":"Outmatched…","del":"sigh","fb":"miss"},
    "ui.generalsOpen": {"who":"ruler","pri":1,"zh":["众将何在？","诸君听令！"],"en":"Where are my generals?","del":"command","fb":"ack","court":1,"cd":20,"shell":1},
    "ui.titleBoard": {"who":"ruler","pri":1,"zh":["论功行赏！"],"en":"Reward by merit!","del":"command","fb":"grant","court":1,"cd":20,"shell":1},
    "ui.shopOpen": {"who":"merchant","pri":1,"zh":["客官里面请！","新到的好货！"],"en":"Come in, come in! Fresh goods!","del":"command","fb":"ack","cd":20,"shell":1},
    "ui.save": {"who":"gen","pri":1,"zh":["已记录在案。"],"en":"It is recorded.","del":"command","fb":"ack","cd":20,"shell":1},
    "ui.tourneyAnnounce": {"who":"herald","pri":2,"zh":["天下英雄，会于平乐！"],"en":"Heroes of the realm, gather at Pingle!","del":"command","fb":"tourney.open","tpl":{"city":"天下英雄，会于{city}！"},"shell":1},
    "ui.monthStart": {"who":"ruler","pri":1,"zh":["新的一月，诸事待理。"],"en":"A new month; much to do.","del":"command","fb":"ack","court":1,"cd":20,"shell":1},
    "evt.card.nature": {"who":"gen","pri":1,"zh":["天有异象，请主公定夺。"],"en":"Heaven sends a sign. Your decision, my lord.","del":"command","fb":"ack"},
    "evt.card.society": {"who":"gen","pri":1,"zh":["城中有事，请主公定夺。"],"en":"Trouble in the city. What are your orders?","del":"command","fb":"ack"},
    "evt.card.court": {"who":"gen","pri":1,"zh":["朝中有议，请主公裁决。"],"en":"The court awaits your ruling.","del":"command","fb":"ack"},
    "evt.card.people": {"who":"gen","pri":1,"zh":["有人求见主公。"],"en":"Someone seeks an audience, my lord.","del":"command","fb":"ack"},
    "evt.card.global": {"who":"gen","pri":2,"zh":["天下大势有变！"],"en":"The tide of the realm is turning!","del":"command","fb":"ack"},
    "evt.choice.good": {"who":"gen","pri":1,"zh":["此事办妥了！"],"en":"It is settled well!","del":"command","fb":"great"},
    "evt.choice.bad": {"who":"gen","pri":1,"zh":["事与愿违……"],"en":"It did not go as hoped…","del":"sigh","fb":"miss"},
    "fest.open": {"who":"ruler","pri":2,"zh":["佳节同庆！","与民同乐！"],"en":"Let us celebrate together!","del":"command","fb":"victory","court":1},
    "wenhui.win": {"who":"gen","pri":2,"zh":["文章千古事！"],"en":"Writing endures a thousand ages!","del":"command","fb":"great"},
    "debate.stance.yinjing": {"who":"gen","pri":1,"zh":["子曰——"],"en":"The Master said—","del":"command","fb":"ack"},
    "debate.stance.sheyu": {"who":"gen","pri":1,"zh":["譬如——"],"en":"It is like—","del":"command","fb":"ack"},
    "debate.stance.bonan": {"who":"gen","pri":1,"zh":["此言差矣！"],"en":"You are mistaken!","del":"command","fb":"ack"},
    "oath.swear": {"who":"gen","pri":3,"zh":["不求同年同月同日生，但愿同年同月同日死！"],"en":"Not born on the same day, but let us die on the same day!","del":"command","fb":"thanks"},
    "marriage.accept": {"who":"target","pri":2,"zh":["结秦晋之好！"],"en":"Let our houses be joined!","del":"command","fb":"allyYes"},
    "submit.offer": {"who":"target","pri":3,"zh":["愿举州相让。"],"en":"I offer you my province.","del":"command","fb":"thanks"},
    "victory.wangdao": {"who":"ruler","pri":3,"zh":["王道荡荡，天下归心！"],"en":"The Kingly Way prevails; all hearts turn to us!","del":"command","fb":"victory","court":1},
    "cmd.build.start": {"who":"gen","pri":1,"zh":["动工！"],"en":"Break ground!","del":"command","fb":"work"},
    "build.done": {"who":"gen","pri":2,"zh":["大功落成！"],"en":"The work is complete!","del":"command","fb":"great"},
    "cmd.caravan.start": {"who":"gen","pri":1,"zh":["商队出发！"],"en":"The caravan sets out!","del":"command","fb":"move"},
    "caravan.return": {"who":"gen","pri":2,"zh":["满载而归！"],"en":"Back with full loads!","del":"command","fb":"great"},
    "cmd.explore.start": {"who":"gen","pri":1,"zh":["探访名胜去！"],"en":"Off to explore!","del":"command","fb":"move"},
    "exped.find": {"who":"gen","pri":2,"zh":["有所发现！"],"en":"A discovery!","del":"command","fb":"great"},
    "cmd.gift.start": {"who":"gen","pri":1,"zh":["奉上薄礼。"],"en":"We present a humble gift.","del":"command","fb":"work"},
    "cmd.marriage.start": {"who":"ruler","pri":2,"zh":["愿结姻亲。"],"en":"Let us be joined by marriage.","del":"command","fb":"allyYes","court":1},
    "cmd.tribute.start": {"who":"gen","pri":1,"zh":["岁贡已备。"],"en":"The tribute is ready.","del":"command","fb":"work"},
    "tribute.accept": {"who":"target","pri":2,"zh":["贡礼收下了。"],"en":"Your tribute is accepted.","del":"command","fb":"allyYes"},
    "hostage.depart": {"who":"gen","pri":2,"zh":["臣此去，必不辱命。"],"en":"I go, and will not disgrace you.","del":"command","fb":"move"},
    "hostage.return": {"who":"gen","pri":2,"zh":["臣回来了！"],"en":"I have returned!","del":"command","fb":"thanks"},
    "cmd.truce.start": {"who":"gen","pri":1,"zh":["愿息干戈。"],"en":"Let the weapons rest.","del":"command","fb":"ack"},
    "truce.accept": {"who":"target","pri":2,"zh":["暂且罢兵。"],"en":"We lay down arms for now.","del":"command","fb":"allyYes"},
    "cmd.tradepact.start": {"who":"gen","pri":1,"zh":["互通有无。"],"en":"Let us trade freely.","del":"command","fb":"work"},
    "mission.done": {"who":"ruler","pri":2,"zh":["国策已成！"],"en":"Our policy is achieved!","del":"command","fb":"great","court":1},
  },
  LINES: {
    "zh": {"ack":["遵命！","末将领命！","交给我吧！"],"work":["这就去办！","即刻动身！"],"recruit":["招募义勇！"],"train":["操练！","列阵！"],"search":["出城寻访。"],"move":["出发！","开拔！"],"attack":["全军出击！","出征！"],"great":["大功告成！","幸不辱命！"],"miss":["惭愧……"],"charge":["冲啊！","杀！","随我冲锋！"],"retreat":["撤退！"],"crit":["看招！","着！"],"special":["接我绝技！"],"victory":["我军大胜！","胜了！"],"defeat":["可恶……"],"duel":["谁敢与我一战！"],"allyYes":["愿结盟好。"],"allyNo":["休想！"],"grant":["封赏于你！"],"thanks":["谢主公隆恩！"],"cmd.develop.start":["开垦良田！"],"cmd.develop.great":["五谷丰登！"],"cmd.industry.start":["起炉鼓铸！"],"cmd.industry.great":["百炼成钢！"],"cmd.town.start":["修缮闾里！"],"cmd.town.great":["市井繁华！"],"cmd.recruit.start":["招募义勇！"],"cmd.recruit.great":["万众归心！"],"cmd.train.start":["操练！"],"cmd.train.great":["百战之师！"],"cmd.search.start":["出城寻访。"],"cmd.search.none":["一无所获……"],"cmd.search.talent":["何人扰我清梦？"],"cmd.hire.ask":["先生可愿助我一臂之力？"],"cmd.hire.yes":["愿效犬马之劳！"],"cmd.hire.no":["恕难从命。"],"cmd.move.start":["移驻！"],"cmd.transport.start":["押运粮草！"],"cmd.ally.yes":["愿结盟好。"],"cmd.ally.no":["休想！"],"cmd.discord.ok":["离间之计已成。"],"cmd.persuade.yes":["愿效犬马之劳！"],"cmd.attack.start":["出征！"],"cmd.reward.thanks":["谢主公赏赐！"],"cmd.trade.start":["买卖公道！"],"cmd.appoint.yes":["定不负所托！"],"cmd.market.buy":["好兵器！"],"cmd.endMonth":["今月之事已毕。","传令各城，依计行事。"],"ui.generalOpen":["主公有何吩咐？","末将在！"],"news.succession":["先主之志，吾当继之！"],"title.grant":["封赏于你！","加官进爵！"],"title.accept":["谢主公隆恩！"],"title.promote":["更上一层楼！"],"title.revoke":["臣……遵命。"],"title.passedOver":["哼……"],"title.rankUp":["威加四海！"],"item.epic":["好一件宝物！"],"item.legendary":["神兵在手，天下无敌！"],"tourney.enter":["天下英雄，尽在此地！"],"tourney.win":["天下第一！"],"bat.select":["在！","何事？","请下令！"],"bat.move":["前进！","跟上！"],"bat.attack":["攻击！","杀过去！"],"bat.tactic":["看我妙计！","中我计了！"],"bat.tacticFail":["计策被识破了……"],"bat.fire":["火攻！"],"bat.enemyRuler":["敌军主将在此！"],"bat.reinforce":["援军到了！"],"bat.lowMorale":["士气低落……"],"bat.rout":["我军败了……"],"bat.captured":["我……被俘了。"],"bat.cityTaken":["城池已破！"],"bat.hurt":["呃！"],"clash.crit":["看招！"],"duel.accept":["来得好！"],"duel.refuse":["不与匹夫斗！"],"duel.win":["胜负已分！"],"duel.lose":["我输了……"],"duel.parry":["看破！"],"duel.guardcrush":["破！"],"duel.finisher":["到此为止！"],"duel.crit":["着！"],"tourney.open":["群雄毕至，比武开始！"],"tourney.award":["天下第一，实至名归！"],"tourney.lose":["技不如人……"],"ui.generalsOpen":["众将何在？","诸君听令！"],"ui.titleBoard":["论功行赏！"],"ui.shopOpen":["客官里面请！","新到的好货！"],"ui.save":["已记录在案。"],"ui.tourneyAnnounce":["天下英雄，会于平乐！"],"ui.monthStart":["新的一月，诸事待理。"],"evt.card.nature":["天有异象，请主公定夺。"],"evt.card.society":["城中有事，请主公定夺。"],"evt.card.court":["朝中有议，请主公裁决。"],"evt.card.people":["有人求见主公。"],"evt.card.global":["天下大势有变！"],"evt.choice.good":["此事办妥了！"],"evt.choice.bad":["事与愿违……"],"fest.open":["佳节同庆！","与民同乐！"],"wenhui.win":["文章千古事！"],"debate.stance.yinjing":["子曰——"],"debate.stance.sheyu":["譬如——"],"debate.stance.bonan":["此言差矣！"],"oath.swear":["不求同年同月同日生，但愿同年同月同日死！"],"marriage.accept":["结秦晋之好！"],"submit.offer":["愿举州相让。"],"victory.wangdao":["王道荡荡，天下归心！"],"cmd.build.start":["动工！"],"build.done":["大功落成！"],"cmd.caravan.start":["商队出发！"],"caravan.return":["满载而归！"],"cmd.explore.start":["探访名胜去！"],"exped.find":["有所发现！"],"cmd.gift.start":["奉上薄礼。"],"cmd.marriage.start":["愿结姻亲。"],"cmd.tribute.start":["岁贡已备。"],"tribute.accept":["贡礼收下了。"],"hostage.depart":["臣此去，必不辱命。"],"hostage.return":["臣回来了！"],"cmd.truce.start":["愿息干戈。"],"truce.accept":["暂且罢兵。"],"cmd.tradepact.start":["互通有无。"],"mission.done":["国策已成！"]},
    "ja": {"ack":["ははっ！","かしこまりました！"],"work":["ただちに取りかかります！"],"recruit":["兵を募れ！"],"train":["鍛えよ！"],"search":["人材を探してまいります。"],"move":["出立！"],"attack":["全軍、進め！"],"great":["見事、成し遂げました！"],"miss":["面目ない……"],"charge":["かかれ！","者ども、かかれ！"],"retreat":["退け！"],"crit":["くらえ！"],"special":["我が秘技を見よ！"],"victory":["勝ったぞ！"],"defeat":["無念……"],"duel":["我と勝負せよ！"],"allyYes":["盟を結ぼう。"],"allyNo":["断る！"],"grant":["そなたに位を授ける！"],"thanks":["ありがたき幸せ！"],"cmd.develop.start":["新田を拓け！"],"cmd.develop.great":["五穀豊穣！"],"cmd.industry.start":["炉に火を入れよ！"],"cmd.industry.great":["百錬の鋼なり！"],"cmd.town.start":["町を整えよ！"],"cmd.town.great":["町が賑わっております！"],"cmd.recruit.great":["万民が集いました！"],"cmd.train.great":["百戦錬磨の軍なり！"],"cmd.search.start":["人材を探してまいります。"],"cmd.move.start":["移駐せよ！"],"cmd.transport.start":["兵糧を運べ！"],"cmd.attack.start":["出陣！"],"cmd.build.start":["普請を始めよ！"],"build.done":["見事に落成いたしました！"],"cmd.caravan.start":["隊商、出立！"],"caravan.return":["満載で戻りました！"],"cmd.explore.start":["名所を訪ねてまいります！"],"exped.find":["何か見つけましたぞ！"],"cmd.gift.start":["粗品を献上いたします。"],"cmd.marriage.start":["縁組を結びましょう。"],"cmd.truce.start":["矛を収めましょう。"],"cmd.tradepact.start":["互いに交易いたしましょう。"],"mission.done":["国策、成就いたしました！"],"tourney.open":["群雄集えり、試合を始めよ！"],"tourney.award":["天下一、まことに見事！"],"tourney.win":["天下一なり！"]},
    "ko": {"ack":["분부대로 하겠습니다!"],"work":["즉시 시행하겠습니다!"],"recruit":["병사를 모아라!"],"train":["훈련하라!"],"search":["인재를 찾아 나서겠습니다."],"move":["출발하라!"],"attack":["전군, 진격하라!"],"great":["큰 공을 세웠습니다!"],"miss":["면목이 없습니다……"],"charge":["돌격하라!"],"retreat":["후퇴하라!"],"crit":["받아라!"],"special":["나의 비기를 보아라!"],"victory":["우리가 이겼다!"],"defeat":["분하다……"],"duel":["누가 나와 겨루겠느냐!"],"allyYes":["동맹을 맺읍시다."],"allyNo":["어림없다!"],"grant":["그대에게 벼슬을 내리노라!"],"thanks":["성은이 망극하옵니다!"],"cmd.develop.start":["새 밭을 일구어라!"],"cmd.develop.great":["오곡이 풍성하옵니다!"],"cmd.industry.start":["화로에 불을 지펴라!"],"cmd.industry.great":["백 번 단련한 강철이다!"],"cmd.town.start":["마을을 정비하라!"],"cmd.town.great":["저잣거리가 번성하옵니다!"],"cmd.recruit.great":["만백성이 모여들었습니다!"],"cmd.train.great":["백전의 군대로다!"],"cmd.search.start":["인재를 찾아 나서겠습니다."],"cmd.move.start":["이동하라!"],"cmd.transport.start":["군량을 호송하라!"],"cmd.attack.start":["출정하라!"],"cmd.build.start":["공사를 시작하라!"],"build.done":["공사가 완공되었습니다!"],"cmd.caravan.start":["상단, 출발하라!"],"caravan.return":["가득 싣고 돌아왔습니다!"],"cmd.explore.start":["명승지를 탐방하러 가겠습니다!"],"exped.find":["무언가를 찾아냈습니다!"],"cmd.gift.start":["약소한 예물을 바칩니다."],"cmd.marriage.start":["혼인으로 맺어집시다."],"cmd.truce.start":["창을 거둡시다."],"cmd.tradepact.start":["서로 교역합시다."],"mission.done":["국책을 이루었습니다!"],"tourney.open":["영웅들이 모였다, 시합을 시작하라!"],"tourney.award":["천하제일, 그 이름에 걸맞도다!"],"tourney.win":["천하제일이다!"]},
    "vi": {"ack":["Tuân lệnh!"],"work":["Thần đi làm ngay!"],"recruit":["Chiêu mộ nghĩa binh!"],"train":["Luyện binh!"],"search":["Thần đi tìm hiền tài."],"move":["Xuất phát!"],"attack":["Toàn quân xuất kích!"],"great":["Đại công cáo thành!"],"miss":["Thần hổ thẹn…"],"charge":["Xung phong!"],"retreat":["Rút lui!"],"crit":["Đỡ này!"],"special":["Hãy xem tuyệt kỹ của ta!"],"victory":["Ta thắng rồi!"],"defeat":["Đáng hận…"],"duel":["Ai dám đấu với ta!"],"allyYes":["Xin kết đồng minh."],"allyNo":["Đừng hòng!"],"grant":["Ta phong tước cho ngươi!"],"thanks":["Đội ơn chúa công!"],"cmd.develop.start":["Khai khẩn ruộng mới!"],"cmd.develop.great":["Ngũ cốc được mùa!"],"cmd.industry.start":["Đốt lò lên!"],"cmd.industry.great":["Thép trăm lần tôi luyện!"],"cmd.town.start":["Sửa sang phố phường!"],"cmd.town.great":["Phố chợ phồn thịnh!"],"cmd.recruit.great":["Muôn dân quy phục!"],"cmd.train.great":["Đạo quân trăm trận!"],"cmd.search.start":["Thần đi tìm hiền tài."],"cmd.move.start":["Chuyển quân!"],"cmd.transport.start":["Áp tải lương thảo!"],"cmd.attack.start":["Xuất chinh!"],"cmd.build.start":["Khởi công!"],"build.done":["Công trình đã hoàn thành!"],"cmd.caravan.start":["Đoàn buôn lên đường!"],"caravan.return":["Trở về đầy ắp hàng!"],"cmd.explore.start":["Đi thám hiểm danh thắng!"],"exped.find":["Có phát hiện rồi!"],"cmd.gift.start":["Xin dâng lễ mọn."],"cmd.marriage.start":["Xin kết thông gia."],"cmd.truce.start":["Xin tạm ngưng binh đao."],"cmd.tradepact.start":["Cùng nhau giao thương."],"mission.done":["Quốc sách đã thành!"],"tourney.open":["Anh hùng hội tụ, tỉ võ bắt đầu!"],"tourney.award":["Thiên hạ đệ nhất, thật xứng danh!"],"tourney.win":["Thiên hạ đệ nhất!"]},
    "ms": {"ack":["Siap, Tuanku!"],"work":["Segera dilaksanakan!"],"recruit":["Kumpulkan pasukan!"],"train":["Berlatih!"],"search":["Hamba pergi mencari orang berbakat."],"move":["Berangkat!"],"attack":["Seluruh pasukan, serbu!"],"great":["Berhasil gemilang!"],"miss":["Ampun, Tuanku…"],"charge":["Serbu!"],"retreat":["Mundur!"],"crit":["Rasakan ini!"],"special":["Lihatlah jurus hamba!"],"victory":["Kita menang!"],"defeat":["Celaka…"],"duel":["Siapa berani melawanku!"],"allyYes":["Mari bersekutu."],"allyNo":["Tidak sudi!"],"grant":["Kuberi engkau gelar!"],"thanks":["Terima kasih, Tuanku!"],"cmd.develop.start":["Buka sawah baru!"],"cmd.develop.great":["Panen melimpah!"],"cmd.industry.start":["Nyalakan tungku!"],"cmd.industry.great":["Baja seratus tempaan!"],"cmd.town.start":["Perbaiki kampung!"],"cmd.town.great":["Pasar ramai sekali!"],"cmd.recruit.great":["Rakyat berbondong-bondong datang!"],"cmd.train.great":["Pasukan seratus pertempuran!"],"cmd.search.start":["Hamba pergi mencari orang berbakat."],"cmd.move.start":["Pindahkan pasukan!"],"cmd.transport.start":["Kawal perbekalan!"],"cmd.attack.start":["Berangkat perang!"],"cmd.build.start":["Mulai membangun!"],"build.done":["Bangunan telah selesai!"],"cmd.caravan.start":["Kafilah berangkat!"],"caravan.return":["Pulang dengan muatan penuh!"],"cmd.explore.start":["Pergi menjelajah!"],"exped.find":["Ada penemuan!"],"cmd.gift.start":["Terimalah hadiah kecil ini."],"cmd.marriage.start":["Mari bersatu lewat pernikahan."],"cmd.truce.start":["Mari letakkan senjata."],"cmd.tradepact.start":["Mari berdagang bersama."],"mission.done":["Kebijakan negara tercapai!"],"tourney.open":["Para pahlawan berkumpul, mulai bertanding!"],"tourney.award":["Nomor satu di bawah langit, sungguh layak!"],"tourney.win":["Nomor satu di bawah langit!"]},
    "mn": {"ack":["Зарлигаар!"],"work":["Одоо хийнэ!"],"recruit":["Цэрэг дайчил!"],"train":["Бэлтгэл хий!"],"search":["Хүн олохоор явъя."],"move":["Мордъё!"],"attack":["Бүх цэрэг, довтол!"],"great":["Амжилттай!"],"miss":["Уучлаарай…"],"charge":["Хурай!","Довтол!"],"retreat":["Ухар!"],"crit":["Энийг ав!"],"special":["Миний ур чадварыг хар!"],"victory":["Бид яллаа!"],"defeat":["Харамсалтай…"],"duel":["Хэн надтай тулалдана!"],"allyYes":["Холбоотон болъё."],"allyNo":["Үгүй!"],"grant":["Чамд цол олгоё!"],"thanks":["Баярлалаа, хаан минь!"],"cmd.develop.start":["Шинэ тариалан эхлүүл!"],"cmd.develop.great":["Таван тариа арвин!"],"cmd.industry.start":["Зуухаа асаа!"],"cmd.industry.great":["Зуун удаа хатуужсан ган!"],"cmd.town.start":["Хотоо засварла!"],"cmd.town.great":["Зах худалдаа цэцэглэж байна!"],"cmd.recruit.great":["Түмэн олон нэгдэв!"],"cmd.train.great":["Зуун тулааны цэрэг!"],"cmd.search.start":["Хүн олохоор явъя."],"cmd.move.start":["Нүүлгэ!"],"cmd.transport.start":["Хүнс тээвэрлэ!"],"cmd.attack.start":["Аян дайнд мордъё!"],"cmd.build.start":["Барилга эхлүүл!"],"build.done":["Барилга дууслаа!"],"cmd.caravan.start":["Жингийн цуваа мордлоо!"],"caravan.return":["Дүүрэн ачаатай ирлээ!"],"cmd.explore.start":["Газар судлахаар явъя!"],"exped.find":["Нэг юм оллоо!"],"cmd.gift.start":["Өчүүхэн бэлэг өргөе."],"cmd.marriage.start":["Ураг барилдъя."],"cmd.truce.start":["Зэвсгээ хураая."],"cmd.tradepact.start":["Харилцан худалдаа хийе."],"mission.done":["Төрийн бодлого биеллээ!"],"tourney.open":["Баатрууд цугларлаа, тэмцээн эхэлье!"],"tourney.award":["Тэнгэр доорх нэгдүгээр, үнэхээр зохистой!"],"tourney.win":["Тэнгэр доорх нэгдүгээр!"]},
    "kk": {"ack":["Құп болады!"],"work":["Қазір орындаймын!"],"recruit":["Әскер жина!"],"train":["Жаттық!"],"search":["Дарын іздеп барамын."],"move":["Аттан!"],"attack":["Барша әскер, шабуыл!"],"great":["Ұлы жеңіс!"],"miss":["Кешіріңіз…"],"charge":["Алға!","Шабуыл!"],"retreat":["Шегін!"],"crit":["Мә, ал!"],"special":["Менің өнерімді көр!"],"victory":["Жеңдік!"],"defeat":["Қап…"],"duel":["Кім менімен жекпе-жекке шығады!"],"allyYes":["Одақ құрайық."],"allyNo":["Жоқ!"],"grant":["Саған атақ беремін!"],"thanks":["Рақмет, тақсыр!"],"cmd.develop.start":["Жаңа егістік ашыңдар!"],"cmd.develop.great":["Мол астық!"],"cmd.industry.start":["Пешті жағыңдар!"],"cmd.industry.great":["Жүз рет шыңдалған болат!"],"cmd.town.start":["Қаланы жөндеңдер!"],"cmd.town.great":["Базар гүлденді!"],"cmd.recruit.great":["Мың сан халық жиналды!"],"cmd.train.great":["Жүз шайқастың әскері!"],"cmd.search.start":["Дарын іздеп барамын."],"cmd.move.start":["Көшіріңдер!"],"cmd.transport.start":["Азықты жеткізіңдер!"],"cmd.attack.start":["Жорыққа аттан!"],"cmd.build.start":["Құрылысты бастаңдар!"],"build.done":["Құрылыс аяқталды!"],"cmd.caravan.start":["Керуен жолға шықты!"],"caravan.return":["Толы жүкпен оралдық!"],"cmd.explore.start":["Жер шолуға барамыз!"],"exped.find":["Бір нәрсе таптық!"],"cmd.gift.start":["Шағын сыйлық ұсынамыз."],"cmd.marriage.start":["Құда болайық."],"cmd.truce.start":["Қаруды тастайық."],"cmd.tradepact.start":["Өзара сауда жасайық."],"mission.done":["Мемлекеттік саясат орындалды!"],"tourney.open":["Батырлар жиналды, сайыс басталсын!"],"tourney.award":["Аспан астындағы бірінші, лайықты!"],"tourney.win":["Аспан астындағы бірінші!"]},
    "pra": {"ack":["जं देवो आणवेदि!"],"work":["दाणिं करेमि!"],"recruit":["सेण्णं संगेण्हध!"],"train":["अब्भसह!"],"search":["गुणिं अण्णेसामि।"],"move":["गच्छामो!"],"attack":["सव्वे, पहरह!"],"great":["सिद्धं!"],"miss":["खमीअदु…"],"charge":["जअदु!","पहरह!"],"retreat":["ओसरह!"],"crit":["गेण्ह!"],"special":["पेक्ख मे कोसल्लं!"],"victory":["विजओ अम्हाणं!"],"defeat":["हद्धी…"],"duel":["को मए सह जुज्झिस्सदि!"],"allyYes":["संधिं करेम्ह।"],"allyNo":["ण कदा वि!"],"grant":["पदं दे देमि!"],"thanks":["अणुग्गहीदो म्हि!"]},
    "sa": {"ack":["यथाज्ञापयति देवः!"],"work":["इदानीमेव करोमि!"],"recruit":["सैन्यं संगृह्णीत!"],"train":["अभ्यसत!"],"search":["गुणिनमन्विष्यामि।"],"move":["प्रस्थीयताम्!"],"attack":["सर्वसेने, आक्रमत!"],"great":["सिद्धम्!"],"miss":["क्षम्यताम्…"],"charge":["जय!","आक्रमत!"],"retreat":["अपसरत!"],"crit":["गृहाण!"],"special":["पश्य मे कौशलम्!"],"victory":["विजयोऽस्माकम्!"],"defeat":["हा धिक्…"],"duel":["को मया सह योत्स्यते!"],"allyYes":["सन्धिं कुर्मः।"],"allyNo":["न कदापि!"],"grant":["पदं ते ददामि!"],"thanks":["अनुगृहीतोऽस्मि!"]},
    "ta": {"ack":["உத்தரவு, அரசே!"],"work":["உடனே செய்கிறேன்!"],"recruit":["படை திரட்டு!"],"train":["பயிற்சி செய்!"],"search":["அறிஞரைத் தேடிச் செல்கிறேன்."],"move":["புறப்படு!"],"attack":["படையே, தாக்கு!"],"great":["பெருவெற்றி!"],"miss":["மன்னியுங்கள்…"],"charge":["முன்னேறு!","தாக்கு!"],"retreat":["பின்வாங்கு!"],"crit":["வாங்கிக்கொள்!"],"special":["என் கலையைப் பார்!"],"victory":["நாம் வென்றோம்!"],"defeat":["ஐயோ…"],"duel":["என்னுடன் போரிட யார் துணிவார்!"],"allyYes":["நட்புக் கொள்வோம்."],"allyNo":["ஒருபோதும் இல்லை!"],"grant":["உனக்குப் பட்டம் தருகிறேன்!"],"thanks":["நன்றி, அரசே!"],"cmd.develop.start":["புதிய நிலத்தை உழுங்கள்!"],"cmd.develop.great":["அமோக விளைச்சல்!"],"cmd.industry.start":["உலையை மூட்டுங்கள்!"],"cmd.industry.great":["நூறு முறை வடித்த எஃகு!"],"cmd.town.start":["ஊரைச் சீரமையுங்கள்!"],"cmd.town.great":["சந்தை செழிக்கிறது!"],"cmd.recruit.great":["மக்கள் திரண்டு வந்தனர்!"],"cmd.train.great":["நூறு போர் கண்ட படை!"],"cmd.search.start":["அறிஞரைத் தேடிச் செல்கிறேன்."],"cmd.move.start":["இடம் மாறுங்கள்!"],"cmd.transport.start":["உணவைக் காவலுடன் கொண்டு செல்லுங்கள்!"],"cmd.attack.start":["போருக்குப் புறப்படு!"],"cmd.build.start":["கட்டத் தொடங்குங்கள்!"],"build.done":["கட்டடம் நிறைவுற்றது!"],"cmd.caravan.start":["வணிகக் குழு புறப்பட்டது!"],"caravan.return":["நிறைந்த சுமையுடன் திரும்பினோம்!"],"cmd.explore.start":["ஆராயச் செல்கிறோம்!"],"exped.find":["ஒன்று கண்டுபிடித்தோம்!"],"cmd.gift.start":["சிறு காணிக்கை அளிக்கிறோம்."],"cmd.marriage.start":["மண உறவால் இணைவோம்."],"cmd.truce.start":["ஆயுதங்களை வைப்போம்."],"cmd.tradepact.start":["ஒருவருக்கொருவர் வணிகம் செய்வோம்."],"mission.done":["அரசுத் திட்டம் நிறைவேறியது!"],"tourney.open":["வீரர்கள் கூடினர், போட்டி தொடங்கட்டும்!"],"tourney.award":["உலகில் முதல்வன், தகுதியானவன்!"],"tourney.win":["உலகில் முதல்வன்!"]},
    "si": {"ack":["එසේය, දේවයන් වහන්ස!"],"work":["දැන්ම කරනවා!"],"recruit":["හමුදාව රැස් කරනු!"],"train":["පුහුණු වෙනු!"],"search":["දක්ෂයන් සොයා යමි."],"move":["පිටත් වෙමු!"],"attack":["මුළු හමුදාවම, පහර දෙනු!"],"great":["ජයග්‍රහණයයි!"],"miss":["සමාවෙන්න…"],"charge":["ඉදිරියට!"],"retreat":["පසු බසිනු!"],"crit":["මෙන්න!"],"special":["මගේ හැකියාව බලනු!"],"victory":["අපි දිනුවා!"],"defeat":["අහෝ…"],"duel":["මා සමඟ සටනට කවුද එන්නේ!"],"allyYes":["මිත්‍ර වෙමු."],"allyNo":["කිසිදා නැත!"],"grant":["ඔබට පදවියක් දෙමි!"],"thanks":["ජය වේවා!"],"cmd.develop.start":["අලුත් කුඹුරු සාරනු!"],"cmd.develop.great":["අස්වැන්න සරුයි!"],"cmd.industry.start":["උදුන දල්වනු!"],"cmd.industry.great":["සිය වරක් තැළූ වානේ!"],"cmd.town.start":["නගරය අලුත්වැඩියා කරනු!"],"cmd.town.great":["වෙළඳපොළ සමෘද්ධයි!"],"cmd.recruit.great":["දහස් ගණන් ජනයා එක්වූහ!"],"cmd.train.great":["සිය සටන් ජයගත් හමුදාව!"],"cmd.search.start":["දක්ෂයන් සොයා යමි."],"cmd.move.start":["ස්ථාන මාරු කරනු!"],"cmd.transport.start":["ආහාර ආරක්ෂාවෙන් ගෙනයනු!"],"cmd.attack.start":["යුද්ධයට පිටත් වෙමු!"],"cmd.build.start":["ඉදිකිරීම අරඹනු!"],"build.done":["ඉදිකිරීම නිම විය!"],"cmd.caravan.start":["වෙළඳ කණ්ඩායම පිටත් විය!"],"caravan.return":["පිරුණු බඩු සමඟ ආපසු ආවෙමු!"],"cmd.explore.start":["ගවේෂණයට යමු!"],"exped.find":["යමක් සොයාගත්තා!"],"cmd.gift.start":["කුඩා තෑග්ගක් පිළිගන්වමු."],"cmd.marriage.start":["විවාහයෙන් එක්වෙමු."],"cmd.truce.start":["ආයුධ බිම තබමු."],"cmd.tradepact.start":["එකිනෙකා සමඟ වෙළඳාම් කරමු."],"mission.done":["රාජ්‍ය ප්‍රතිපත්තිය සාර්ථකයි!"],"tourney.open":["වීරයෝ රැස් වූහ, තරඟය අරඹමු!"],"tourney.award":["ලොව පළමුවැන්නා, සුදුසුමයි!"],"tourney.win":["ලොව පළමුවැන්නා!"]},
    "fa": {"ack":["فرمان شماست!"],"work":["هم‌اکنون!"],"recruit":["سپاه گرد آورید!"],"train":["تمرین کنید!"],"search":["به جستجوی کاردانان می‌روم."],"move":["برویم!"],"attack":["همه، یورش!"],"great":["آفرین!"],"miss":["ببخشید…"],"charge":["به پیش!","یورش!"],"retreat":["عقب‌نشینی!"],"crit":["بگیر!"],"special":["هنر مرا ببین!"],"victory":["پیروز شدیم!"],"defeat":["دریغا…"],"duel":["کیست که با من نبرد کند؟"],"allyYes":["پیمان ببندیم."],"allyNo":["هرگز!"],"grant":["تو را لقب می‌دهم!"],"thanks":["سپاس، شاهنشاه!"],"cmd.develop.start":["زمین تازه را شخم بزنید!"],"cmd.develop.great":["خرمن پربار!"],"cmd.industry.start":["کوره‌ها را بیفروزید!"],"cmd.industry.great":["پولادِ صدبار آبدیده!"],"cmd.town.start":["کوی‌ها را آباد کنید!"],"cmd.town.great":["بازار پررونق است!"],"cmd.recruit.great":["هزاران تن به ما پیوستند!"],"cmd.train.great":["سپاهِ صد نبرد!"],"cmd.search.start":["به جستجوی کاردانان می‌روم."],"cmd.move.start":["جابه‌جا شوید!"],"cmd.transport.start":["آذوقه را بدرقه کنید!"],"cmd.attack.start":["به جنگ!"],"cmd.build.start":["ساختن را آغاز کنید!"],"build.done":["بنا به پایان رسید!"],"cmd.caravan.start":["کاروان به راه افتاد!"],"caravan.return":["با بار پر بازگشتیم!"],"cmd.explore.start":["به کاوش می‌رویم!"],"exped.find":["چیزی یافتیم!"],"cmd.gift.start":["پیشکشی ناچیز تقدیم می‌کنیم."],"cmd.marriage.start":["با پیوند زناشویی یکی شویم."],"cmd.truce.start":["جنگ‌افزار فرو نهیم."],"cmd.tradepact.start":["با هم داد و ستد کنیم."],"mission.done":["سیاست کشور به انجام رسید!"],"tourney.open":["پهلوانان گرد آمدند، نبرد آغاز شود!"],"tourney.award":["نخستینِ جهان، به‌راستی سزاوار!"],"tourney.win":["نخستینِ جهان!"]},
    "syc": {"ack":["ʔēn, māry!"],"work":["hāšā ʕābed nā!"],"recruit":["kannešw ḥaylā!"],"train":["ʔetdarrašw!"],"search":["ʔāzel nā wa-bāʕē nā."],"move":["nēzal!"],"attack":["kulkon, qrubw!"],"great":["šappīr!"],"miss":["šbuq lī…"],"charge":["lqrābā!"],"retreat":["hpukw!"],"crit":["sab!"],"special":["ḥzaw ʔummānūtī!"],"victory":["zkayn!"],"defeat":["way lī…"],"duel":["mannū neqrob ʕammī?"],"allyYes":["nqīm qyāmā."],"allyNo":["lā lʕālam!"],"grant":["yāheb nā lāk ʔīqārā!"],"thanks":["ṭaybūtāk, māry!"]},
    "ka": {"ack":["დიახ, ბატონო!"],"work":["ახლავე!"],"recruit":["შეკრიბეთ ლაშქარი!"],"train":["ივარჯიშეთ!"],"search":["წავალ და მოვძებნი."],"move":["წავედით!"],"attack":["ყველამ, შეუტიეთ!"],"great":["საუცხოოა!"],"miss":["მაპატიეთ…"],"charge":["წინ!","გაუმარჯოს!"],"retreat":["უკან დაიხიეთ!"],"crit":["აჰა!"],"special":["იხილეთ ჩემი ხელოვნება!"],"victory":["გავიმარჯვეთ!"],"defeat":["ვაიმე…"],"duel":["ვინ შემებრძოლება?"],"allyYes":["მოკავშირეები ვიყოთ."],"allyNo":["არასოდეს!"],"grant":["წოდებას გიბოძებ!"],"thanks":["მადლობა, ბატონო!"],"cmd.develop.start":["ახალი ყანა მოხნეთ!"],"cmd.develop.great":["უხვი მოსავალი!"],"cmd.industry.start":["ქურა აანთეთ!"],"cmd.industry.great":["ასჯერ წრთობილი ფოლადი!"],"cmd.town.start":["ქალაქი მოაწესრიგეთ!"],"cmd.town.great":["ბაზარი ჰყვავის!"],"cmd.recruit.great":["ათასობით ხალხი შემოგვიერთდა!"],"cmd.train.great":["ასი ბრძოლის ლაშქარი!"],"cmd.search.start":["წავალ და ნიჭიერებს მოვძებნი."],"cmd.move.start":["გადაადგილდით!"],"cmd.transport.start":["სურსათი გააცილეთ!"],"cmd.attack.start":["ლაშქრობაში!"],"cmd.build.start":["მშენებლობა დაიწყეთ!"],"build.done":["მშენებლობა დასრულდა!"],"cmd.caravan.start":["ქარავანი გაემგზავრა!"],"caravan.return":["სავსე ტვირთით დავბრუნდით!"],"cmd.explore.start":["დასაზვერად მივდივართ!"],"exped.find":["რაღაც ვიპოვეთ!"],"cmd.gift.start":["მცირე ძღვენს მოგართმევთ."],"cmd.marriage.start":["ქორწინებით დავუკავშირდეთ."],"cmd.truce.start":["იარაღი დავყაროთ."],"cmd.tradepact.start":["ერთმანეთთან ვივაჭროთ."],"mission.done":["სახელმწიფო საქმე აღსრულდა!"],"tourney.open":["გმირები შეიკრიბნენ, დაიწყოს შეჯიბრი!"],"tourney.award":["ქვეყნად პირველი, ღირსეულად!"],"tourney.win":["ქვეყნად პირველი!"]},
    "ar": {"ack":["سمعاً وطاعة!"],"work":["حالاً!"],"recruit":["اجمعوا الجند!"],"train":["تدرّبوا!"],"search":["سأبحث عن الأكفاء."],"move":["هيا بنا!"],"attack":["يا قوم، احملوا!"],"great":["تمّ الأمر!"],"miss":["عفواً…"],"charge":["إلى الأمام!","احملوا!"],"retreat":["تراجعوا!"],"crit":["خذها!"],"special":["انظر إلى مهارتي!"],"victory":["انتصرنا!"],"defeat":["يا للخسارة…"],"duel":["من يبارزني؟"],"allyYes":["فلنتحالف."],"allyNo":["أبداً!"],"grant":["أمنحك لقباً!"],"thanks":["شكراً يا مولاي!"],"cmd.develop.start":["احرثوا أرضاً جديدة!"],"cmd.develop.great":["حصاد وفير!"],"cmd.industry.start":["أوقدوا الأفران!"],"cmd.industry.great":["فولاذ سُقي مئة مرة!"],"cmd.town.start":["أصلحوا الأحياء!"],"cmd.town.great":["الأسواق مزدهرة!"],"cmd.recruit.great":["أقبل الناس بالآلاف!"],"cmd.train.great":["جيش المئة معركة!"],"cmd.search.start":["سأبحث عن الأكفاء."],"cmd.move.start":["انتقلوا!"],"cmd.transport.start":["احرسوا المؤن!"],"cmd.attack.start":["إلى الحرب!"],"cmd.build.start":["ابدؤوا البناء!"],"build.done":["اكتمل البناء!"],"cmd.caravan.start":["انطلقت القافلة!"],"caravan.return":["عدنا بأحمال وافرة!"],"cmd.explore.start":["نمضي للاستكشاف!"],"exped.find":["وجدنا شيئاً!"],"cmd.gift.start":["نقدّم هدية متواضعة."],"cmd.marriage.start":["فلنتصاهر."],"cmd.truce.start":["فلنضع السلاح."],"cmd.tradepact.start":["فلنتبادل التجارة."],"mission.done":["تحققت سياسة الدولة!"],"tourney.open":["اجتمع الأبطال، فليبدأ النزال!"],"tourney.award":["الأول تحت السماء، وعن جدارة!"],"tourney.win":["الأول تحت السماء!"]},
    "gez": {"ack":["እወ፡ እግዚእየ!"],"work":["ይእዜ እገብር!"],"recruit":["አስተጋብኡ ሐራ!"],"train":["ተመሀሩ!"],"search":["አሐውር ወአኀሥሥ።"],"move":["ንሑር!"],"attack":["ኵልክሙ፡ ተቃተሉ!"],"great":["ሠናይ!"],"miss":["ስረይ ሊተ…"],"charge":["ሞዐ!"],"retreat":["ተመየጡ!"],"crit":["ንሣእ!"],"special":["ርኢ ጥበብየ!"],"victory":["ሞዕነ!"],"defeat":["አሌ ሊተ…"],"duel":["መኑ ይትቃተለኒ?"],"allyYes":["ንግበር ኪዳነ።"],"allyNo":["አልቦ!"],"grant":["እሁበከ ክብረ!"],"thanks":["ብሩክ፡ ንጉሥ!"]},
    "la": {"ack":["Ita, domine!","Fiat!"],"work":["Statim faciam!"],"recruit":["Milites conscribite!"],"train":["Exercemini!"],"search":["Viros idoneos quaeram."],"move":["Proficiscimur!"],"attack":["Omnes, impetum facite!"],"great":["Optime factum!"],"miss":["Ignosce mihi…"],"charge":["Ad arma!","Feri!"],"retreat":["Receptui canite!"],"crit":["Hoc habe!"],"special":["Ecce artem meam!"],"victory":["Vicimus!"],"defeat":["Vae mihi…"],"duel":["Quis mecum pugnabit?"],"allyYes":["Foedus faciamus."],"allyNo":["Numquam!"],"grant":["Te honore orno!"],"thanks":["Gratias tibi ago, domine!"]},
    "grc": {"ack":["Ναί, δέσποτα!"],"work":["Εὐθέως ποιήσω!"],"recruit":["Στρατολογεῖτε!"],"train":["Γυμνάζεσθε!"],"search":["Ζητήσω ἄνδρας ἀγαθούς."],"move":["Ἄγωμεν!"],"attack":["Πάντες, ὁρμᾶτε!"],"great":["Κάλλιστα!"],"miss":["Συγγνώμην…"],"charge":["Ἀλαλαί!","Ὁρμᾶτε!"],"retreat":["Ἀναχωρεῖτε!"],"crit":["Λαβέ!"],"special":["Ἰδοὺ ἡ τέχνη μου!"],"victory":["Νενικήκαμεν!"],"defeat":["Οἴμοι…"],"duel":["Τίς μοι μαχεῖται;"],"allyYes":["Σπονδὰς ποιησώμεθα."],"allyNo":["Οὐδέποτε!"],"grant":["Τιμῶ σε ἀξιώματι!"],"thanks":["Χάρις σοι, δέσποτα!"]},
    "got": {"ack":["Ja, frauja!"],"work":["Suns taujau!"],"recruit":["Galaþoþ hari!"],"train":["Arbaidjiþ!"],"search":["Sokja mannans godans."],"move":["Gaggam!"],"attack":["Gaggiþ du waihjon!"],"great":["Waila!"],"miss":["Wai…"],"charge":["~roar","Gaggiþ!"],"retreat":["Gawandeiþ!"],"crit":["Nim!"],"special":["Saiƕ!"],"victory":["Sigis!"],"defeat":["Wai mis…"],"duel":["Ƕas weihiþ miþ mis?"],"allyYes":["Gawairþi!"],"allyNo":["Ni!"],"grant":["Giba þus mizdon!"],"thanks":["Awiliuþ, frauja!"]},
    "cy": {"ack":["Ie, arglwydd!"],"work":["Ar unwaith!"],"recruit":["Casglwch y llu!"],"train":["Ymarferwch!"],"search":["Af i chwilio."],"move":["Ymaith!"],"attack":["Pawb, ymosodwch!"],"great":["Campus!"],"miss":["Mae'n ddrwg gen i…"],"charge":["I'r gad!"],"retreat":["Encilio!"],"crit":["Cymer hwn!"],"special":["Gwelwch fy nawn!"],"victory":["Buddugoliaeth!"],"defeat":["Gwae fi…"],"duel":["Pwy a ymladd â mi?"],"allyYes":["Byddwn gyfeillion."],"allyNo":["Byth!"],"grant":["Rhoddaf it urddas!"],"thanks":["Diolch, arglwydd!"],"cmd.develop.start":["Arddwch dir newydd!"],"cmd.develop.great":["Cynhaeaf toreithiog!"],"cmd.industry.start":["Cyneuwch y ffwrneisi!"],"cmd.industry.great":["Dur a dymherwyd ganwaith!"],"cmd.town.start":["Trwsiwch y strydoedd!"],"cmd.town.great":["Mae'r farchnad yn ffynnu!"],"cmd.recruit.great":["Daeth miloedd atom!"],"cmd.train.great":["Byddin can brwydr!"],"cmd.search.start":["Af i chwilio am ddoniau."],"cmd.move.start":["Symudwch!"],"cmd.transport.start":["Hebryngwch y cyflenwadau!"],"cmd.attack.start":["I ryfel!"],"cmd.build.start":["Dechreuwch adeiladu!"],"build.done":["Mae'r gwaith wedi'i orffen!"],"cmd.caravan.start":["Mae'r fintai fasnach ar ei ffordd!"],"caravan.return":["Yn ôl â llwythi llawn!"],"cmd.explore.start":["Awn i archwilio!"],"exped.find":["Darganfyddiad!"],"cmd.gift.start":["Cyflwynwn rodd fechan."],"cmd.marriage.start":["Unwn trwy briodas."],"cmd.truce.start":["Rhown yr arfau i lawr."],"cmd.tradepact.start":["Masnachwn â'n gilydd."],"mission.done":["Cyflawnwyd polisi'r deyrnas!"],"tourney.open":["Daeth yr arwyr ynghyd, dechreued yr ornest!"],"tourney.award":["Cyntaf dan y nef, a haeddiannol!"],"tourney.win":["Cyntaf dan y nef!"]},
    "ga": {"ack":["Sea, a thiarna!"],"work":["Láithreach!"],"recruit":["Bailígí an slua!"],"train":["Cleachtaigí!"],"search":["Rachaidh mé ar lorg."],"move":["Ar aghaidh linn!"],"attack":["Ionsaígí go léir!"],"great":["Ar fheabhas!"],"miss":["Is oth liom…"],"charge":["Abú!"],"retreat":["Cúlaígí!"],"crit":["Seo duit!"],"special":["Féach ar mo chumas!"],"victory":["Bua!"],"defeat":["Mo léan…"],"duel":["Cé a throidfidh liom?"],"allyYes":["Bímis inár gcairde."],"allyNo":["Choíche!"],"grant":["Bronnaim céim ort!"],"thanks":["Go raibh maith agat, a thiarna!"],"cmd.develop.start":["Treabhaigí talamh nua!"],"cmd.develop.great":["Fómhar flúirseach!"],"cmd.industry.start":["Lasaigí na foirnéisí!"],"cmd.industry.great":["Cruach a cruadhaíodh céad uair!"],"cmd.town.start":["Deisígí na sráideanna!"],"cmd.town.great":["Tá an margadh faoi bhláth!"],"cmd.recruit.great":["Tháinig na mílte chugainn!"],"cmd.train.great":["Arm céad cath!"],"cmd.search.start":["Rachaidh mé ar lorg daoine cumasacha."],"cmd.move.start":["Bogaigí!"],"cmd.transport.start":["Tionlacaigí na soláthairtí!"],"cmd.attack.start":["Chun cogaidh!"],"cmd.build.start":["Tosaígí ag tógáil!"],"build.done":["Tá an obair críochnaithe!"],"cmd.caravan.start":["Tá an carbhán ar a bhealach!"],"caravan.return":["Ar ais le hualaí lána!"],"cmd.explore.start":["Ar aghaidh linn ag taiscéaladh!"],"exped.find":["Fuaireamar rud éigin!"],"cmd.gift.start":["Bronnaimid bronntanas beag."],"cmd.marriage.start":["Bímis aontaithe trí phósadh."],"cmd.truce.start":["Leagaimis na hairm."],"cmd.tradepact.start":["Déanaimis trádáil le chéile."],"mission.done":["Tá polasaí na ríochta curtha i gcrích!"],"tourney.open":["Tá na laochra bailithe, tosaíodh an comórtas!"],"tourney.award":["An chéad duine faoin spéir, go tuillte!"],"tourney.win":["An chéad duine faoin spéir!"]},
    "txb": {"ack":["Walo!"],"work":["Kartse!"],"recruit":["~shout"],"train":["~shout"],"search":["~hm"],"move":["~shout"],"attack":["Walo! ~roar"],"great":["Kartse!"],"miss":["~sigh"],"charge":["~roar"],"retreat":["~shout"],"crit":["~shout"],"special":["Ñakte!"],"victory":["Kartse! Kartse!"],"defeat":["~sigh"],"duel":["~roar"],"allyYes":["Kartse."],"allyNo":["~no"],"grant":["Walo!"],"thanks":["Walo!"]},
    "xbc": {"ack":["Bago šao!"],"work":["~hm"],"recruit":["~shout"],"train":["~shout"],"search":["~hm"],"move":["~shout"],"attack":["Šaonanošao!"],"great":["~cheer"],"miss":["~sigh"],"charge":["Šaonanošao!"],"retreat":["~shout"],"crit":["~shout"],"special":["Bago!"],"victory":["Šaonanošao!"],"defeat":["~sigh"],"duel":["~roar"],"allyYes":["~hm"],"allyNo":["~no"],"grant":["Bago šao!"],"thanks":["Bago šao!"]},
    "xmr": {"ack":["Qore!"],"work":["~hm"],"recruit":["~shout"],"train":["~shout"],"search":["~hm"],"move":["~shout"],"attack":["Apedemak!"],"great":["Amani!"],"miss":["~sigh"],"charge":["Apedemak!"],"retreat":["~shout"],"crit":["~shout"],"special":["Apedemak!"],"victory":["Amani! Amani!"],"defeat":["~sigh"],"duel":["Apedemak!"],"allyYes":["Qore."],"allyNo":["~no"],"grant":["Qore!"],"thanks":["Qore! Qore!"]},
    "ber": {"ack":["Ih, agellid!"],"work":["Ih!"],"recruit":["~shout"],"train":["~shout"],"search":["~hm"],"move":["Ɣer zdat!"],"attack":["Ɣer zdat!"],"great":["Agellid!"],"miss":["~sigh"],"charge":["Ɣer zdat!"],"retreat":["~shout"],"crit":["~shout"],"special":["~roar"],"victory":["Agellid! Agellid!"],"defeat":["~sigh"],"duel":["~roar"],"allyYes":["Azul."],"allyNo":["Ala!"],"grant":["Agellid!"],"thanks":["Tanemmirt, agellid!"]},
    "os": {"ack":["Хорз, æлдар!"],"work":["Хорз!"],"recruit":["~shout"],"train":["~shout"],"search":["~hm"],"move":["Размæ!"],"attack":["Размæ!"],"great":["Хорз!"],"miss":["~sigh"],"charge":["Размæ!"],"retreat":["~shout"],"crit":["~shout"],"special":["~roar"],"victory":["Уæлахиз!"],"defeat":["~sigh"],"duel":["~roar"],"allyYes":["Хорз."],"allyNo":["Нæ!"],"grant":["Æлдар!"],"thanks":["Бузныг, æлдар!"]},
  },
  PROFILES: {"herald":{"voice":["m","m2","f"],"rate":0.92,"pitch":-1.5,"gain":1,"note":"the tournament herald, ui.tourneyAnnounce"},"merchant":{"voice":["m2","m","f"],"rate":1.06,"pitch":1,"gain":0.95,"note":"the 胡商 / 海商 and the shopkeeper, ui.shopOpen"}},
  RULER_TAG: {"fa":{"attack":"شاهنشاه! به پیش!","victory":"پیروز!"},"ar":{"attack":"المقه! احملوا!","victory":"حمد المقه!"},"pra":{"ack":"महाणुभाव महाराय!"}},
  SIGNATURE: {"董卓":{"lingua":"zh","text":"顺我者昌，逆我者亡！"},"袁绍":{"lingua":"zh","text":"四世三公，谁敢不从！"},"曹操":{"lingua":"zh","text":"周公吐哺，天下归心！"},"刘备":{"lingua":"zh","text":"汉室可兴！"},"孙坚":{"lingua":"zh","text":"江东子弟，随我来！"},"袁术":{"lingua":"zh","text":"天命在我！"},"公孙瓒":{"lingua":"zh","text":"白马义从，随我冲锋！"},"刘表":{"lingua":"zh","text":"保境安民，荆州无忧。"},"刘焉":{"lingua":"zh","text":"益州，天府之国。"},"马腾":{"lingua":"zh","text":"西凉铁骑，所向披靡！"},"陶谦":{"lingua":"zh","text":"徐州百姓，托付于君。"},"孔融":{"lingua":"zh","text":"座上客常满，樽中酒不空。"},"韩馥":{"lingua":"zh","text":"冀州……容我三思。"},"张鲁":{"lingua":"zh","text":"五斗米道，济世安民。"},"张杨":{"lingua":"zh","text":"并州儿郎，随我来！"},"刘繇":{"lingua":"zh","text":"扬州之地，岂容外人！"},"陆康":{"lingua":"zh","text":"庐江城在人在！"},"孟获":{"lingua":"zh","text":"南中男儿，谁敢来犯！"},"孙策":{"lingua":"zh","text":"小霸王在此！"},"刘璋":{"lingua":"zh","text":"益州之民，休养生息。"},"马超":{"lingua":"zh","text":"锦马超在此！"},"公孙康":{"lingua":"zh","text":"辽东自守，静观其变。"},"公孙度":{"lingua":"zh","text":"辽东之王，岂受汉制！"},"士燮":{"lingua":"zh","text":"交趾四十年太平。"},"卑弥呼":{"lingua":"ja","text":"鬼道をもって国を治めん。","zh":"以鬼道治国。"},"卑弥弓呼":{"lingua":"ja","text":"女王など認めぬ！","zh":"我不认什么女王！"},"故国川王":{"lingua":"ko","text":"백성이 나라의 근본이다!","zh":"百姓乃国之根本！"},"首露王":{"lingua":"ko","text":"구지봉에 하늘의 뜻이 내렸노라!","zh":"龟旨峰上，天意降临！"},"魁头":{"lingua":"mn","text":"Мордъё!","zh":"出发！"},"於夫罗":{"lingua":"kk","text":"Тәңірі жар болсын!","zh":"愿长生天护佑！"},"胡维色迦":{"lingua":"xbc","text":"Šaonanošao!","zh":"王中之王！"},"耶若室利":{"lingua":"pra","text":"जअदु महाराओ!","zh":"大王万胜！"},"迦梨迦罗":{"lingua":"ta","text":"காவிரி எம் உயிர்!","zh":"高韦里河是我们的命！"},"沃洛吉斯":{"lingua":"fa","text":"شاهنشاه منم!","zh":"我乃万王之王！"},"戈契赫尔":{"lingua":"fa","text":"پارس از آن ماست!","zh":"波斯是我们的！"},"阿布加尔":{"lingua":"syc","text":"Māry ʔAbgar malkā!","zh":"我主阿布加尔王！"},"加达拉特":{"lingua":"gez","text":"ንጉሠ አክሱም!","zh":"阿克苏姆之王！"},"康茂德":{"lingua":"la","text":"Hercules Romanus sum!","zh":"我乃罗马的赫拉克勒斯！"},"阿根托科克斯":{"lingua":"cy","text":"Ni ddaw Rhufain i'r mynyddoedd!","zh":"罗马休想踏进群山！"},"巴洛马尔":{"lingua":"got","text":"Hails, þiudan!","zh":"万岁，国王！"},"菲利默":{"lingua":"got","text":"Gaggam!","zh":"我们走！"},"区连":{"lingua":"ms","text":"Kami bebas!","zh":"我们自由了！"}},
  };
})();
