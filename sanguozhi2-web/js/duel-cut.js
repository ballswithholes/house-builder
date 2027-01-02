'use strict';
/* ==========================================================================
   SG.DuelCut —— 会战与单挑之间的转场，盖在两边之上，与出的是哪款格斗游戏无关。
     const c = SG.DuelCut.open({ shot, me, foe })   战场最后一幕 shot（ImageBitmap）被一刀斩开，露出两人对峙
     c.ready() → Promise                            格斗画面备好：对峙图再被斩开；刀光散尽时兑现
     SG.DuelCut.back({ win, me, foe })  → Promise   一闪收刀，写明胜负；兑现时墨幕正要揭开，可以放行战场
     me / foe { name, art 整条 background-image, color }
   只动 transform 与 opacity：两半各是一张静图，慢机器也顺。
   ========================================================================== */
(function (SG) {
  const T = { cut: 620, hold: 1250, open: 560, back: 950 };   // 毫秒：斩开、至少停多久、再斩开、胜负停多久
  const wait = ms => new Promise(r => setTimeout(r, ms)), calm = () => { try { return matchMedia('(prefers-reduced-motion: reduce)').matches; } catch (e) { return false; } };
  const esc = s => String(s || '').replace(/[&<>"]/g, c => '&#' + c.charCodeAt(0) + ';'), isEn = () => !!(SG.I18n && SG.I18n.isEn && SG.I18n.isEn()), L = (en, zh) => (isEn() ? en : zh);
  const sound = (n, v, p) => { try { SG.Sfx.play(n, v, p); } catch (e) { /* 无声 */ } };
  let now = null;
  const col = (c, d) => (/^#[0-9a-f]{3,8}$/i.test(c || '') ? c : d);
  function sides(o) {
    const one = (k, q, d) => `<div class="sg-dc-p ${k}" style="--c:${col(q.color, d)}"><div class="im"></div><b class="nm">${esc(q.name)}</b></div>`;
    return one('a', o.me, '#2f7f74') + one('b', o.foe, '#9a2f22');
  }
  function make(cls, html, o) {
    if (now) now.remove(); const el = now = document.createElement('div'); el.className = 'sg-dc ' + cls + (calm() ? ' is-calm' : '') + (isEn() ? ' en' : ' zh'); el.innerHTML = html; const W = innerWidth || 16, H = innerHeight || 9, deg = (y, x) => (-Math.atan2(y, x) * 180 / Math.PI).toFixed(2) + 'deg'; el.style.setProperty('--r1', deg(0.362 * H, W)); el.style.setProperty('--r2', deg(H, 0.16 * W));   // 刀光与断口同斜（断口见 jade.css 的 clip-path）
    [...el.querySelectorAll('.sg-dc-p .im')].forEach((n, i) => { const a = (i ? o.foe : o.me).art; if (a) n.style.backgroundImage = a; }); document.body.appendChild(el); return el;
  }
  const drop = el => { el.remove(); if (now === el) now = null; };
  function open(o) {
    const el = make('is-in', `${sides(o)}<div class="sg-dc-mid"><i class="blot"></i><b>${L('Duel', '单挑')}</b><small>${L('Preparing the arena…', '正在清场……')}</small></div><div class="sg-dc-h h1"></div><div class="sg-dc-h h2"></div><i class="sg-dc-s s1"></i><i class="sg-dc-s s2"></i>`, o), t0 = Date.now();
    if (o.shot) { for (const h of el.querySelectorAll('.sg-dc-h')) { const c = document.createElement('canvas'); c.width = o.shot.width; c.height = o.shot.height; c.getContext('2d').drawImage(o.shot, 0, 0); h.appendChild(c); } if (o.shot.close) o.shot.close(); } else for (const h of el.querySelectorAll('.sg-dc-h')) h.remove();
    void el.offsetWidth; el.classList.add('cut'); sound('duel', 0.9); setTimeout(() => sound('hit', 0.7), 240); const late = setTimeout(() => el.classList.add('late'), 3200); let done = null;
    return { el, ready() {
      if (done) return done; done = (async () => { await wait(Math.max(0, T.cut + T.hold - (Date.now() - t0))); clearTimeout(late); if (now !== el) return; for (const h of el.querySelectorAll('.sg-dc-h')) h.remove(); el.classList.remove('late'); el.classList.add('away'); sound('duel', 0.8, { pitch: 1.25 }); await wait(T.open); drop(el); })(); return done; }, close() { clearTimeout(late); drop(el); } };
  }
  // 收刀。整幅一闪即满，底下的格斗画面可以随便拆
  function back(o) {
    const w = o.win === 1, l = o.win === 0, top = w ? L('Victory', '得胜') : l ? L('Defeat', '落败') : L('Both stand', '不分胜负'); const el = make('is-back ' + (w ? 'won' : l ? 'lost' : 'even'), `${sides(o)}<div class="sg-dc-mid"><i class="blot"></i><b>${top}</b></div><i class="sg-dc-f"></i><i class="sg-dc-s s2"></i>`, o);
    sound('hit', 0.9); void el.offsetWidth; el.classList.add('cut');
    return wait(T.back).then(() => { if (now !== el) return; el.classList.add('away'); sound('duel', 0.6, { pitch: 1.1 }); setTimeout(() => drop(el), T.open); });
  }
  SG.DuelCut = { T, open, back, close() { if (now) drop(now); } };
})(window.SG = window.SG || {});
