'use strict';
/* ==========================================================================
   三国志-霸王的世界 · 治世 · 事件卡的小签（规则在 js/growth-cards.js；窗口是 js/engage-screen.js 的 showCard）
     cards.chips(op) → 一个选项的花费与所得      cards.got(out) → 办完之后实际得到的
   ========================================================================== */
(function () {
  const SG = window.SG, C = SG && SG.Growth && SG.Growth.cards, U = SG && SG.GrowthUI; if (!C || !U) return;
  const { ic, esc, KI, KN } = U, K = SG.GrowthData.KIND, pct = v => (v > 0 ? '+' : '−') + Math.round(Math.abs(v) * 100) + '%', num = v => (v > 0 ? '+' : '−') + Math.abs(v).toLocaleString('en-US');
  const I = { gold: ['gold', '金'], food: ['food', '粮'], wood: ['gr.wood', '木材'], ore: ['gr.ore', '矿石'], treasure: ['gr.treasure', '宝材'], horse: ['gr.horse', '战马'], officer: ['gr.gen', '武将'], rel: ['diplomacy', '好感'], relAll: ['diplomacy', '四邻好感'], goods: ['trade', '外邦货'], risk: ['gr.lair', '路上的风险'], profit: ['trade', '这一趟的利'],
    roadOpen: ['transport', '各国放行一年'], sea: ['gr.ship', '船队早到，多卖一些'], know: ['gr.know', '学识'], cult: ['gr.cult', '文化'], pres: ['prestige', '声望'], price: ['prestige', '声望'], fav: ['gr.favour', '人情'], exp: ['level', '经验'], tradePact: ['trade', '通商之约'], sets: ['gr.spear', '长枪'], craft: ['gr.bar', '铁料与枪杆'], build: ['gr.eng', '工期'],
    order: ['loyalty', '民心'], town: ['develop.town', '町'], land: ['develop.land', '土地'], ind: ['develop.industry', '产业'], foodKeep: ['gr.granary', '省下的粮'], star: ['gr.star', '明断'] };
  const PC = new Set(['risk', 'profit']), WORD = new Set(['roadOpen', 'sea', 'tradePact', 'fav', 'star', 'price', 'foodKeep', 'craft']);
  function chip(k, v, cost, real) {
    if (k === 'crave') { const i = K.indexOf(v); return '<span class="sg-eng-chip is-gain is-gr"' + SG.UI.tipAttr('那座城大量求购' + KN[i]) + '>' + ic(KI[i], 30) + '<b>' + KN[i] + '</b></span>'; }
    const d = I[k]; if (!d) return ''; const bad = cost || (typeof v === 'number' && v < 0 && k !== 'risk') || k === 'price', txt = typeof v === 'string' ? esc(v) : k === 'build' ? '−' + Math.round(v * 100) + '%' : k === 'price' ? '−6' : real && WORD.has(k) && k !== 'star' ? (k === 'roadOpen' || k === 'tradePact' ? d[1] : num(v)) : WORD.has(k) ? (k === 'fav' && v < 1 ? Math.round(v * 100) + '%' : d[1]) : PC.has(k) ? pct(v) : k === 'officer' ? (cost ? '一人忙一月' : typeof v === 'number' && v < 1 ? '或有人来投' : '') : num(cost ? -v : v);
    return '<span class="sg-eng-chip is-gr ' + (bad ? 'is-cost' : 'is-gain') + '"' + SG.UI.tipAttr(d[1]) + '>' + ic(d[0], 30) + '<b>' + txt + '</b></span>';
  }
  C.chips = op => { const a = Object.keys(op.cost).map(k => chip(k, op.cost[k], 1)).join(''), b = Object.keys(op.gain).map(k => chip(k, op.gain[k], 0)).join(''); return (a || '') + (a && b ? '<i class="sg-eng-arr">→</i>' : '') + (b || (a ? '' : '<span class="sg-eng-chip is-gr">一切照旧</span>')); };
  C.got = out => Object.keys(out || {}).map(k => chip(k, out[k], 0, 1)).join('');
})();
