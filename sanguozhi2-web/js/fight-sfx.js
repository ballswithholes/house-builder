/* ==========================================================================
   js/fight-sfx.js — 单挑模式的音效（全部现场合成，不载入音频文件）
   每个动作一种声音：挥空的风声（轻 / 中 / 重）、命中（轻 / 中 / 重，刀刃再叠一声「铮」）、
   格挡的金属声、反击的高音、抓取与摔地、落地 / 起跳 / 步法、拉弓与放箭的弦声和箭哨、
   刀气的长鸣、风刃的呼啸、八卦阵的低鸣与火柱的爆燃、飞行物相撞、超必杀的鼓与锣、胜负的重锣、开战鼓。
   用 SG.Sfx.defineSfx 登记（名字都以 fm- 开头），播放走 SG.Sfx.play（跟随音效音量设置）。
   SG.FightSfx.init()   登记一次
   ========================================================================== */
(function () {
  'use strict';
  const SG = window.SG = window.SG || {};
  let done = false;
  const GONG = [[180, 1, 1.1], [296, 0.7, 0.9], [412, 0.55, 0.7], [580, 0.4, 0.5], [873, 0.25, 0.35]];
  const bell = (t, u) => { const s = Math.sin(Math.PI * u); return s * s; };

  function recipes(S) {
    const { sine, bpNoise, fm, partials } = S, Rate = S.Rate;
    // 噼啪声：随机时刻的短促脉冲
    const crackle = (d, t0, dur, n, amp, R) => {
      for (let k = 0; k < n; k++) {
        const i0 = Math.round((t0 + R.nextDouble() * dur) * Rate), a = amp * (0.4 + 0.6 * R.nextDouble()), L = Math.round(0.004 * Rate);
        for (let i = 0; i < L && i0 + i < d.length; i++) d[i0 + i] += (R.nextDouble() * 2 - 1) * a * Math.exp(-i / (L * 0.3));
      }
    };
    return {
      // ---- 挥空
      'fm-whoosh-l': { dur: 0.16, level: -15, build(d, R) { bpNoise(d, 0, 0.16, 900, 1.4, 1, 0, bell, R, 2800); } },
      'fm-whoosh-m': { dur: 0.22, level: -13, build(d, R) { bpNoise(d, 0, 0.22, 600, 1.3, 1, 0, bell, R, 2200); } },
      'fm-whoosh-h': { dur: 0.34, level: -11, build(d, R) {
        bpNoise(d, 0, 0.34, 340, 1.2, 1, 0, (t, u) => bell(t, Math.pow(u, 0.7)), R, 1600);
        bpNoise(d, 0.04, 0.28, 150, 1, 0.6, 0, bell, R, 320, 'lp');
      } },
      // ---- 命中
      'fm-hit-l': { dur: 0.16, level: -8, build(d, R) {
        bpNoise(d, 0, 0.02, 2400, 0.8, 1, 0.0005, 0.008, R, 0, 'hp');
        sine(d, 0, 0.1, 190, 1, 0.001, 0.03, 95);
        bpNoise(d, 0, 0.06, 900, 1.2, 0.7, 0.001, 0.02, R);
      } },
      'fm-hit-m': { dur: 0.28, level: -6, build(d, R) {
        bpNoise(d, 0, 0.025, 2000, 0.7, 1, 0.0005, 0.01, R, 0, 'hp');
        sine(d, 0, 0.22, 150, 1.2, 0.001, 0.06, 58);
        bpNoise(d, 0, 0.14, 700, 1, 0.9, 0.001, 0.04, R, 300);
      } },
      'fm-hit-h': { dur: 0.55, level: -4, build(d, R) {
        bpNoise(d, 0, 0.03, 1800, 0.7, 1, 0.0005, 0.012, R, 0, 'hp');
        sine(d, 0, 0.5, 95, 1.6, 0.001, 0.15, 36);
        bpNoise(d, 0, 0.32, 520, 0.9, 1, 0.001, 0.09, R, 170, 'lp');
        partials(d, 0.005, 0.3, [[1250, 0.35, 0.08], [2030, 0.25, 0.06]], 1);
      } },
      'fm-slash': { dur: 0.24, level: -13, build(d, R) {
        bpNoise(d, 0, 0.12, 2600, 0.9, 1, 0.001, 0.04, R, 6500, 'hp');
        partials(d, 0, 0.22, [[2350, 0.4, 0.07], [3550, 0.25, 0.05]], 1);
      } },
      'fm-counter': { dur: 0.5, level: -9, build(d, R) {
        partials(d, 0, 0.5, [[1760, 0.6, 0.25], [2640, 0.4, 0.18], [3520, 0.2, 0.1]], 1);
        bpNoise(d, 0, 0.05, 4000, 1, 0.6, 0.001, 0.02, R, 0, 'hp');
      } },
      // ---- 格挡：金属相碰
      'fm-block': { dur: 0.32, level: -9, build(d, R) {
        partials(d, 0, 0.32, [[820, 0.7, 0.07], [1460, 0.55, 0.06], [2380, 0.4, 0.05], [3310, 0.25, 0.04]], 1);
        bpNoise(d, 0, 0.03, 3000, 0.8, 0.8, 0.0005, 0.01, R, 0, 'hp');
        sine(d, 0, 0.08, 240, 0.5, 0.001, 0.02, 140);
      } },
      // ---- 抓、摔
      'fm-grab': { dur: 0.24, level: -10, build(d, R) { bpNoise(d, 0, 0.12, 1300, 1.2, 0.8, 0.002, 0.04, R); sine(d, 0.02, 0.18, 120, 1, 0.002, 0.05, 78); } },
      'fm-slam': { dur: 0.75, level: -4, build(d, R) {
        sine(d, 0, 0.65, 72, 1.8, 0.002, 0.2, 30);
        bpNoise(d, 0, 0.5, 300, 0.8, 1, 0.002, 0.12, R, 85, 'lp');
        bpNoise(d, 0.02, 0.22, 1400, 1, 0.3, 0.002, 0.05, R);
        crackle(d, 0.03, 0.2, 14, 0.25, R);
      } },
      // ---- 步法
      'fm-land': { dur: 0.12, level: -19, build(d, R) { sine(d, 0, 0.1, 110, 1, 0.001, 0.03, 70); bpNoise(d, 0, 0.05, 800, 1, 0.5, 0.001, 0.015, R); } },
      'fm-jump': { dur: 0.16, level: -21, build(d, R) { bpNoise(d, 0, 0.16, 700, 1.5, 1, 0, bell, R, 1500); } },
      'fm-step': { dur: 0.15, level: -17, build(d, R) { bpNoise(d, 0, 0.11, 1500, 1, 0.9, 0.001, 0.025, R, 600); sine(d, 0, 0.06, 140, 0.6, 0.001, 0.02, 90); } },
      // ---- 弓：拉弦声、放箭弦响 + 箭哨
      'fm-bow-draw': { dur: 0.3, level: -19, build(d, R) { fm(d, 0, 0.28, 120, 2.5, 3, 0.8, 0.25, 0.5); bpNoise(d, 0, 0.28, 900, 4, 0.3, 0.05, 0.2, R); } },
      'fm-arrow': { dur: 0.6, level: -9, build(d, R) {
        for (let h = 1; h <= 5; h++) sine(d, 0, 0.22, 196 * h * (1 + 0.002 * h * h), 0.6 / h, 0.0005, 0.08 / Math.sqrt(h));
        bpNoise(d, 0, 0.01, 4000, 0.7, 0.6, 0.0005, 0.004, R, 0, 'hp');
        sine(d, 0.03, 0.55, 2700, 0.3, 0.02, 0.22, 1800);
        bpNoise(d, 0.02, 0.5, 3200, 3, 0.45, 0.01, 0.2, R, 2200);
      } },
      // ---- 关羽 刀气：长鸣
      'fm-blade-qi': { dur: 0.65, level: -9, build(d, R) {
        bpNoise(d, 0, 0.5, 800, 1.1, 1, 0, bell, R, 3500);
        partials(d, 0.02, 0.6, [[1900, 0.45, 0.25], [2860, 0.3, 0.2], [4100, 0.15, 0.12]], 1, 0.03);
      } },
      // ---- 诸葛亮 风刃：呼啸
      'fm-wind': { dur: 0.75, level: -10, build(d, R) {
        bpNoise(d, 0, 0.75, 480, 1.6, 1, 0, (t, u) => Math.pow(Math.sin(Math.PI * u), 1.5), R, 1400);
        bpNoise(d, 0, 0.75, 1200, 5, 0.4, 0, (t, u) => Math.sin(Math.PI * u) * (0.6 + 0.4 * Math.sin(t * 38)), R, 2300);
      } },
      // ---- 八卦阵低鸣、火柱爆燃
      'fm-seal': { dur: 0.55, level: -15, build(d) { fm(d, 0, 0.55, 220, 1.5, 2, 0.6, 0.3, 0.5); partials(d, 0, 0.55, [[440, 0.3, 0.3], [660, 0.2, 0.25]], 1, 0.05); } },
      'fm-fire': { dur: 0.95, level: -5, build(d, R) {
        sine(d, 0, 0.4, 80, 1.2, 0.003, 0.12, 44);
        bpNoise(d, 0, 0.9, 260, 0.7, 1, 0.01, (t) => Math.min(1, t / 0.03) * Math.exp(-t / 0.35), R, 1300, 'lp');
        crackle(d, 0.02, 0.8, 70, 0.35, R);
      } },
      // ---- 飞行物相撞
      'fm-clash': { dur: 0.5, level: -6, build(d, R) {
        bpNoise(d, 0, 0.04, 3000, 0.8, 1, 0.0005, 0.012, R, 0, 'hp');
        partials(d, 0, 0.5, [[1320, 0.6, 0.2], [1980, 0.45, 0.16], [2970, 0.3, 0.12]], 1);
        sine(d, 0, 0.2, 120, 0.8, 0.001, 0.06, 70);
      } },
      // ---- 超必杀：太鼓一击 + 锣 + 上扬的光
      'fm-super': { dur: 1.3, level: -4, build(d, R) {
        sine(d, 0, 0.8, 65, 1.6, 0.002, 0.3, 40);
        bpNoise(d, 0, 0.06, 500, 1, 0.6, 0.001, 0.03, R, 0, 'lp');
        partials(d, 0.02, 1.25, GONG, 0.45);
        sine(d, 0.05, 0.9, 700, 0.25, 0.3, 0.45, 2600);
        bpNoise(d, 0.05, 0.8, 1500, 2, 0.35, 0, bell, R, 5000);
      } },
      'fm-ko': { dur: 1.9, level: -3, build(d, R) {
        sine(d, 0, 1.3, 55, 1.8, 0.002, 0.5, 30);
        bpNoise(d, 0, 0.7, 220, 0.8, 0.8, 0.002, 0.2, R, 70, 'lp');
        partials(d, 0.03, 1.85, GONG.map(p => [p[0] * 0.8, p[1], p[2] * 1.4]), 0.6);
      } },
      // ---- 回合开始：太鼓两响
      'fm-drum': { dur: 0.55, level: -6, build(d, R) {
        sine(d, 0, 0.35, 90, 1.5, 0.001, 0.12, 55); bpNoise(d, 0, 0.04, 600, 1, 0.5, 0.001, 0.015, R);
        sine(d, 0.17, 0.35, 96, 1.3, 0.001, 0.11, 58); bpNoise(d, 0.17, 0.04, 600, 1, 0.45, 0.001, 0.015, R);
      } },
    };
  }

  function init() {
    if (done || !SG.Sfx || !SG.Sfx.defineSfx || !SG.Sfx.synth) return;
    done = true;
    const R = recipes(SG.Sfx.synth);
    for (const k in R) { try { SG.Sfx.defineSfx(k, Object.assign({ replace: true }, R[k])); } catch (e) { /* 忽略 */ } }
  }
  // 播放：按人物在场上的位置左右声像，音高随机 ±4%，免得一样的声音听着单调
  function play(name, vol, x) {
    try {
      init();
      if (!SG.Sfx || !SG.Sfx.play) return;
      SG.Sfx.play(name, vol == null ? 0.8 : vol, { pitch: 0.96 + Math.random() * 0.08, pan: x == null ? 0 : Math.max(-0.7, Math.min(0.7, x / 6)) });
    } catch (e) { /* 无声音 */ }
  }
  SG.FightSfx = { init, play };
})();
