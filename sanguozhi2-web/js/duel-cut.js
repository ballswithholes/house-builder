'use strict';
/* ==========================================================================
   SG.DuelCut —— 会战与单挑之间的转场，盖在两边之上，与出的是哪款格斗游戏无关。
     const c = SG.DuelCut.open({ shot, me, foe })   战场最后一幕 shot（ImageBitmap）被一刀斩开，露出两人对峙
     c.ready() → Promise                            格斗画面备好：对峙图再被斩开；刀光散尽时兑现
     c.kit(a, b)                                    两人的家底（SG.DuelGear.of）：装备一件件亮出，数值当场加进合计；亮完才斩开，按键或点一下可略过
     SG.DuelCut.back({ win, me, foe })  → Promise   一闪收刀，写明胜负；兑现时墨幕正要揭开，可以放行战场
     me / foe { name, art 整条 background-image, color }
   只动 transform 与 opacity：两半各是一张静图，慢机器也顺。
   ========================================================================== */
(function (SG) {
  const T = { cut: 620, hold: 1250, open: 560, back: 950, item: { epic: 520, legendary: 700, other: 330 }, first: 520, rest: 1900 };   // 毫秒：斩开、至少停多久、再斩开、胜负停多久；每件装备占多久（越珍贵越久）、第一件前、亮完后
  const wait = ms => new Promise(r => setTimeout(r, ms)), calm = () => { try { return matchMedia('(prefers-reduced-motion: reduce)').matches; } catch (e) { return false; } };
  const esc = s => String(s || '').replace(/[&<>"]/g, c => '&#' + c.charCodeAt(0) + ';'), isEn = () => !!(SG.I18n && SG.I18n.isEn && SG.I18n.isEn()), L = (en, zh) => (isEn() ? en : zh);
  const sound = (n, v, p) => { try { SG.Sfx.play(n, v, p); } catch (e) { /* 无声 */ } };
  let now = null;
  // ---- 家底：上半是随身的装备，下半是合计 ----
  const big = v => Math.round(v).toLocaleString('en-US');
  // 名品（epic）有光芒与流光；神品（legendary）再加火星，落下时整边一亮
  // 光芒画成一张图再转：遮罩每帧都要重算，慢机器吃不消
  const rays = {}; const ray = q => rays[q] || (rays[q] = (() => { const c = document.createElement('canvas'), n = 256, h = n / 2, x = c.getContext('2d'), k = q === 'epic' ? '213,160,255' : '255,206,112'; c.width = c.height = n; const g = x.createRadialGradient(h, h, h * 0.2, h, h, h); g.addColorStop(0, `rgba(${k},1)`); g.addColorStop(1, `rgba(${k},0)`); x.fillStyle = g; x.filter = 'blur(1.5px)'; for (let i = 0; i < 15; i++) { const a = i / 15 * 2 * Math.PI, w = i % 2 ? 0.07 : 0.12; x.beginPath(); x.moveTo(h, h); x.arc(h, h, h, a - w, a + w); x.fill(); } return c.toDataURL(); })());
  const FX = q => (q === 'epic' || q === 'legendary' ? `<i class="ray" style="background-image:url(${ray(q)})"></i><i class="glow"></i>` + (q === 'legendary' ? '<i class="sp"></i>'.repeat(5) : '') : '');
  function panel(k) {
    const G = SG.DuelGear, N = q => esc(L(q[0], q[1])), say = (s, v) => `<em>${N(G.KEYS[s])}${G.text(s, v) ? ' <b>' + G.text(s, v) + '</b>' : ''}</em>`, el = document.createElement('div'); el.className = 'sg-dc-kit';
    const row = it => `<li class="r-${esc(it.rar)}${it.rows.length ? '' : ' idle'}"><i class="plate"><i></i></i><div class="pic">${FX(it.rar)}${it.pic ? `<img alt="" src="${esc(it.pic)}">` : ''}</div><div class="tx"><strong>${esc(isEn() && SG.I18n.t ? SG.I18n.t(it.name) : it.name)}</strong><span>${it.rows.length ? it.rows.map(r => say(r[0], r[1])).join('') : `<em>${L('No effect in a duel', '单挑中无加成')}</em>`}</span></div></li>`;
    el.innerHTML = `<ul>${k.items.map(row).join('') || `<li class="idle none"><div><span><em>${L('No gear', '未带装备')}</em></span></div></li>`}</ul><i class="boom"></i><div class="tot"><dl class="base"></dl><div class="sum"></div></div>`;
    const base = el.querySelector('.base'), sum = el.querySelector('.sum'), cell = (n, v, up, c) => `<div class="${c || ''}${up ? ' up' : ''}"><dt>${n}</dt><dd>${v}${up ? `<s>${up}</s>` : ''}</dd></div>`; let was = {};
    const show = n => {
      const s = G.total(k.items.slice(0, n)), full = G.LIFE * (1 + (s.hp || 0) / 100), up = q => (s[q] || 0) > (was[q] || 0), plus = q => (up(q) ? G.text(q, s[q] - (was[q] || 0)) : ''), rage = Math.min(1, k.rage + (s.start || 0) / 100);
      base.innerHTML = cell(N(G.KEYS.war), k.war + (s.war || 0), plus('war'), 'war') + cell(N(G.KEYS.intel), k.intel + (s.intel || 0), plus('intel')) + cell(L('Level', '等级'), k.lv) + cell(L('Ultimate', '怒气'), Math.round(rage * 100) + '%', plus('start')) + `<div class="life${up('hp') ? ' up' : ''}"><dt>${N(G.KEYS.hp)}</dt><dd>${big(full * k.hp)} <small>/ ${big(full)}</small>${up('hp') ? `<s>${plus('hp')}</s>` : ''}</dd><i><u style="transform:scaleX(${k.hp.toFixed(3)})"></u></i></div>`;
      sum.innerHTML = Object.keys(G.KEYS).filter(q => s[q] && !['war', 'intel', 'hp', 'start'].includes(q)).map(q => `<em class="${up(q) ? 'up' : ''}">${N(G.KEYS[q])}${G.text(q, s[q]) ? ' <b>' + G.text(q, s[q]) + '</b>' : ''}</em>`).join(''); was = s;
    };
    // 合计栏先按全部装备量好高度，数字往上加时不跳；放不下就整块缩小一点
    const ul = el.querySelector('ul'), tot = el.querySelector('.tot'), lis = [...el.querySelectorAll('li')], fit = (n, v) => { n.style.setProperty(v, 1); for (let z = 1; z > 0.6 && (n.scrollHeight > n.clientHeight + 1 || n.scrollWidth > n.clientWidth + 1); z -= 0.04) n.style.setProperty(v, z.toFixed(2)); };
    return { el, n: k.items.length, rar: k.items.map(q => q.rar), size() { el.classList.add('fit'); sum.style.minHeight = ''; show(k.items.length); fit(tot, '--z'); fit(ul, '--z'); el.classList.remove('fit'); sum.style.minHeight = sum.offsetHeight + 'px'; was = {}; show(0); }, step(i) { const li = lis[i], best = k.items[i].rar === 'legendary'; if (li) li.classList.add('on'); show(i + 1); tot.classList.remove('hit'); void tot.offsetWidth; tot.classList.add('hit'); if (best) { el.classList.remove('best'); void el.offsetWidth; el.classList.add('best'); } }, all() { for (const li of lis) li.classList.add('on'); was = G.total(k.items); show(k.items.length); }, end() { tot.classList.add('end'); } };
  }
  const col = (c, d) => (/^#[0-9a-f]{3,8}$/i.test(c || '') ? c : d);
  function sides(o) {
    const one = (k, q, d) => `<div class="sg-dc-p ${k}" style="--c:${col(q.color, d)}"><div class="im"></div><b class="nm">${esc(q.name)}</b></div>`;
    return one('a', o.me, '#2f7f74') + one('b', o.foe, '#9a2f22');
  }
  function make(cls, html, o) {
    if (now) now.remove(); const el = now = document.createElement('div'); el.className = 'sg-dc ' + cls + (calm() ? ' is-calm' : '') + (isEn() ? ' en' : ' zh'); el.innerHTML = html; const W = innerWidth || 16, H = innerHeight || 9, deg = (y, x) => (-Math.atan2(y, x) * 180 / Math.PI).toFixed(2) + 'deg'; el.style.setProperty('--r1', deg(0.362 * H, W)); el.style.setProperty('--r2', deg(H, 0.16 * W));   // 刀光与断口同斜（断口见 jade.css 的 clip-path）
    [...el.querySelectorAll('.sg-dc-p .im')].forEach((n, i) => { const a = (i ? o.foe : o.me).art; if (a) n.style.backgroundImage = a; }); document.body.appendChild(el); return el;
  }
  const drop = el => { if (el.off) el.off(); el.remove(); if (now === el) now = null; };
  function open(o) {
    const el = make('is-in', `${sides(o)}<div class="sg-dc-mid"><i class="blot"></i><b class="vs">VS</b><small>${L('Preparing the arena…', '正在清场……')}</small></div><div class="sg-dc-h h1"></div><div class="sg-dc-h h2"></div><i class="sg-dc-s s1"></i><i class="sg-dc-s s2"></i>`, o), t0 = Date.now();
    if (o.shot) { for (const h of el.querySelectorAll('.sg-dc-h')) { const c = document.createElement('canvas'); c.width = o.shot.width; c.height = o.shot.height; c.getContext('2d').drawImage(o.shot, 0, 0); h.appendChild(c); } if (o.shot.close) o.shot.close(); } else for (const h of el.querySelectorAll('.sg-dc-h')) h.remove();
    void el.offsetWidth; el.classList.add('cut'); sound('duel', 0.9); setTimeout(() => sound('hit', 0.7), 240); const late = setTimeout(() => el.classList.add('late'), 3200); let done = null, until = 0, skip = null; const skipped = new Promise(r => { skip = r; });
    return { el, kit(a, b) {
      if (now !== el || done || el.querySelector('.sg-dc-kit')) return; const P = [a, b].map(panel), most = Math.max(...P.map(p => p.n)), gaps = Array.from({ length: most }, (_, j) => (calm() ? 0 : Math.max(...P.map(p => (j < p.n ? T.item[p.rar[j]] || T.item.other : 0))))), at = j => gaps.slice(0, j + 1).reduce((x, y) => x + y, 0), start = calm() ? 0 : Math.max(0, T.cut + T.first - (Date.now() - t0)), timers = []; el.classList.add('has-kit'); const fonts = Promise.all(['400 20px "SG Fight"', '600 20px "SG Cond"', 'italic 800 20px "SG Cond"'].map(f => document.fonts.load(f, 'A'))).catch(() => 0);   // 字到了再量一次大小
      P.forEach((p, i) => { el.querySelectorAll('.sg-dc-p')[i].appendChild(p.el); p.size(); if (!p.n) p.all(); fonts.then(() => { if (now === el && !el.querySelector('li.on')) { p.size(); if (!p.n) p.all(); } }); for (let j = 0; j < p.n; j++) timers.push(setTimeout(() => { if (now !== el) return; p.step(j); const q = p.rar[j]; if (q === 'legendary') sound('duel', 0.6, { pitch: 1.15 }); if (!i || j >= P[0].n || q === 'legendary') sound('hit', q === 'legendary' ? 0.6 : q === 'epic' ? 0.42 : 0.28, { pitch: q === 'legendary' ? 0.85 : 1.25 + j * 0.06 }); }, start + at(j))); });
      timers.push(setTimeout(() => { for (const p of P) p.end(); }, start + (most ? at(most - 1) : 0) + 700)); until = Date.now() + start + (most ? at(most - 1) : 0) + T.rest; const go = e => { if (e.type === 'keydown' && e.repeat) return; for (const t of timers) clearTimeout(t); for (const p of P) p.all(); removeEventListener('keydown', go, true); removeEventListener('pointerdown', go, true); skip(); };
      setTimeout(() => { if (now === el) { addEventListener('keydown', go, true); addEventListener('pointerdown', go, true); } }, 700); el.off = () => { for (const t of timers) clearTimeout(t); removeEventListener('keydown', go, true); removeEventListener('pointerdown', go, true); };
    }, ready() {
      if (done) return done; done = (async () => { await wait(Math.max(0, T.cut + T.hold - (Date.now() - t0))); if (until) await Promise.race([wait(Math.max(0, until - Date.now())), skipped]); clearTimeout(late); if (now !== el) return; for (const h of el.querySelectorAll('.sg-dc-h')) h.remove(); el.classList.remove('late'); el.classList.add('away'); sound('duel', 0.8, { pitch: 1.25 }); await wait(T.open); drop(el); })(); return done; }, close() { clearTimeout(late); drop(el); } };
  }
  // 收刀。整幅一闪即满，底下的格斗画面可以随便拆
  function back(o) {
    const w = o.win === 1, l = o.win === 0, top = w ? L('Victory', '得胜') : l ? L('Defeat', '落败') : L('Both stand', '不分胜负'); const el = make('is-back ' + (w ? 'won' : l ? 'lost' : 'even'), `${sides(o)}<div class="sg-dc-mid"><i class="blot"></i><b>${top}</b></div><i class="sg-dc-f"></i><i class="sg-dc-s s2"></i>`, o);
    sound('hit', 0.9); void el.offsetWidth; el.classList.add('cut');
    return wait(T.back).then(() => { if (now !== el) return; el.classList.add('away'); sound('duel', 0.6, { pitch: 1.1 }); setTimeout(() => drop(el), T.open); });
  }
  SG.DuelCut = { T, open, back, close() { if (now) drop(now); } };
})(window.SG = window.SG || {});
