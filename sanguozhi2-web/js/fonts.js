// 字体：本地托管的标题 / 正文 / 拉丁字体（@font-face 见 css/fonts.css）
// SG.Fonts.brush / kai / num   —— 画布与内联样式用的字体栈（与 CSS 变量 --f-brush / --f-display / --f-num 一致）
// SG.Fonts.ready(ms)           —— 等字体载入（最多 ms 毫秒）；画布文字在此之后再画，免得先用系统字体缓存了贴图
// SG.Fonts.loaded              —— 三种字体都已可用
(function () {
  'use strict';
  const SG = window.SG = window.SG || {};
  const FALLBACK_KAI = '"STKaiti","Kaiti SC","KaiTi","BiauKai","Noto Serif SC","Songti SC",serif';
  const Fonts = {
    brush: '"SG Brush","SG Kai",' + FALLBACK_KAI,
    kai: '"SG Latin","SG Kai",' + FALLBACK_KAI,
    num: '"SG Latin","Iowan Old Style","Palatino Linotype","Book Antiqua",Georgia,serif',
    loaded: false,
    _p: null,
    ready(ms) {
      if (!this._p) {
        const fs = typeof document !== 'undefined' && document.fonts;
        if (!fs || !fs.load) { this._p = Promise.resolve(false); }
        else {
          const jobs = ['400 1em "SG Kai"', '700 1em "SG Kai"', '400 1em "SG Brush"', '400 1em "SG Latin"']
            .map(f => fs.load(f, f.includes('Latin') ? 'Aa1' : '霸王').catch(() => []));
          this._p = Promise.all(jobs).then(r => { this.loaded = r.every(x => x && x.length); return this.loaded; });
        }
      }
      const limit = Math.max(0, ms == null ? 3000 : ms);
      return Promise.race([this._p, new Promise(res => setTimeout(() => res(false), limit))]);
    },
  };
  SG.Fonts = Fonts;
  // 尽早开始下载（字体只在被用到时才取；这里主动请求）
  try { if (typeof document !== 'undefined' && document.fonts) Fonts.ready(0); } catch (e) { /* 忽略 */ }
})();
