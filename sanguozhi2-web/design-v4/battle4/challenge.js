'use strict';
/* ==========================================================================
   Blades cross: when two generals lock blades, the player may fight the duel in person.
     the offer    time crawls for three seconds, both portraits slide in, a big F. Nobody presses it: the duel goes on by itself, as always
     F            the battle stops, the game's own page opens the fight (js/duel-plug.js), and the battle goes on where it stopped, with what came of it
     G            a clever general refuses and slips away; his men think less of him for a while
     Only fights that matter are offered, RT.DUEL.most in one battle.
   The rules (RT.DUEL, P.bout…) need no page and know no fighting game: a card goes out, { win: 1 | 0 | -1, me, foe } comes back (health left, 0 to 1).
     RT.DUEL.chance(S, me, foe)   how likely "me" wins if both fight it out by themselves, measured in whole battles
     RT.DUEL.worth(S, me, foe)    how much this fight matters; below RT.DUEL.need(S) it is not offered
     RT.DUEL.card(S, me, foe)     what the prompt shows and the fighting game needs
     S.bout(me, foe, r)           takes the result into the battle
     S.slip(me, foe)              refuses the fight
   ========================================================================== */
(function () {
  const RT = (typeof window !== 'undefined' ? window : globalThis).RT, P = RT.Sim.prototype, { min, max, exp, log, hypot, round } = Math, cl = (v, a, b) => (v < a ? a : v > b ? b : v);
  const D = RT.DUEL = {
    k: { might: 1.3, war: 1.05, lv: 0.02 },   // how much the ratio of strength, of war and the levels between them count for the chance. The shape comes from 388 duels fought to the end by two generals alone (check/duels.js), the size from 99 duels in whole battles: soldiers and friends interfere, so the weaker one wins more often there
    most: 2, gap: 40, first: 6,      // offers in one battle, seconds between two, seconds before the first
    dive: { d: 3.6, pit: 0.40, ms: 520 },   // the camera before the cut: how near, how low, how long
    ask: 3.4, crawl: 0.10,           // seconds to decide, how fast the battle runs meanwhile
    under: 0.35, long: 60, short: 30,// below this chance he is the underdog; how long a fight lasts, and against a much stronger one
    fond: 88, reach: 5,              // war from which a general loves a duel and looks for one from further away
    pay: { even: 50, under: 100, hold: 100, lost: 40 },   // experience on top of the 150 for a duel won
    rally: 8, shy: 12, wits: 8
  };
  const man = (S, u) => (RT.byId && RT.byId[S.gens[u.g].id]) || {}, share = u => cl(u.hp / u.hp0, 0, 1);
  const might = (S, u) => { const G = S.gens[u.g], F = G.fit; return max(1, u.hp) * u.dmg * (G.pw ? G.pw.w : 1) / u.R.cd * (F ? F.own * (1 + F.def) : 1); };
  const lv = (S, u) => { const k = S.gens[u.g].sk; return k ? k.lv : 1; };
  D.odds = (S, a, b) => D.k.might * log(might(S, a) / might(S, b)) + D.k.war * log(max(20, man(S, a).war || 60) / max(20, man(S, b).war || 60)) + D.k.lv * (lv(S, a) - lv(S, b));
  D.chance = (S, a, b) => cl(1 / (1 + exp(-D.odds(S, a, b))), 0.03, 0.97);
  D.under01 = p => cl((0.5 - p) / 0.35, 0, 1);
  // experience for fighting in person: won (on top of LV.pay.duel), held out, lost
  D.reward = (p, win) => (win === 1 ? D.pay.even + round(D.pay.under / 2 * D.under01(p)) + round(D.pay.under / 2 * D.under01(p) ** 2) : win === -1 && p < D.under ? D.pay.hold : D.pay.lost);
  D.canSlip = (S, u) => { const g = man(S, u); return (g.intel || 0) >= (g.war || 0) + D.wits; };
  D.worth = (S, a, b) => {
    const A = man(S, a), B = man(S, b), p = D.chance(S, a, b); let w = 0;
    if (A.ruler || B.ruler) w += 2; else if (A.lead || B.lead) w += 1; if (max(A.war || 0, B.war || 0) >= 90) w += 1.2; if ((B.war || 0) >= D.fond) w += 0.8; if ((A.riv || []).includes(B.uid) || (B.riv || []).includes(A.uid)) w += 2;
    if (p < D.under) w += 1.4; else if (p < 0.65) w += 1; else if (p > 0.85) w -= 2; return w;
  };
  // the longer nobody was asked, the less it takes
  D.need = S => { const q = S.bouts || {}; return 3 - cl((S.t - (q.last || 0)) / 60, 0, 1.6); };
  D.offer = (S, a, b) => { const q = S.bouts || (S.bouts = { n: 0, last: 0 }); return !S.over && !q.no && q.n < D.most && S.t > D.first && (!q.n || S.t - q.last > D.gap) && a.on && b.on && D.worth(S, a, b) >= D.need(S); };
  D.card = (S, a, b) => { const p = D.chance(S, a, b), G = [a, b].map(u => S.gens[u.g]), one = (u, i) => { const g = man(S, u); return { uid: g.uid, war: g.war, intel: g.intel, side: u.side, hp: +share(u).toFixed(3), lv: G[i].sk ? G[i].sk.lv : 1, rage: G[i].sk && G[i].sk.r[3] > 0 ? +cl(1 - S.cool(G[i].sk, 3) / 40, 0, 1).toFixed(2) : 0 }; }; return { me: one(a, 0), foe: one(b, 1), p: +p.toFixed(3), r: +(log(p / (1 - p)) / 1.3).toFixed(3), under: p < D.under, limit: p < D.under || p > 1 - D.under ? D.short : D.long }; };

  // ================================================================ into the battle ==
  const near = (S, u, r, f) => { for (const q of S.units) if (q.on && !q.gen && q.side === u.side && (q.g === u.g || hypot(q.x - u.x, q.z - u.z) < r)) f(q); };
  const quit = (S, a, b) => { if (a.duel) S.part(a.duel); a.shy = b.shy = S.t + D.shy; };
  P.bout = function (a, b, r) {
    const G = this.gens[a.g], p = r.p === undefined ? D.chance(this, a, b) : r.p, win = r.win === 1 || r.win === 0 ? r.win : -1; if (!a.on || !b.on) return null;
    // wounds stay, whoever wins. Nobody comes back healthier than he went
    for (const [u, h, by] of [[a, r.me, b], [b, r.foe, a]]) { const to = u.hp0 * cl(isFinite(h) ? +h : 1, 0.02, 1), d = u.hp - to; if (d > 0) { u.hp = to; if (this.struck) this.struck(this.units[by.i], u, d, 0); } }
    const m = G.bout || (G.bout = { win: 0, hold: 0, lost: 0, xp: 0 }); m[win === 1 ? 'win' : win === 0 ? 'lost' : 'hold']++; m.xp += D.reward(p, win);
    if (win >= 0) {
      const w = win ? a : b, l = win ? b : a; w.stun = 0; w.down = 0; if (this.struck) this.struck(w, l, l.hp, 1); this.die(l, w, 'cut', 2.2);
      near(this, w, 6, q => { this.buff(q, 'dmg', 1.2, D.rally); this.buff(q, 'spd', 1.15, D.rally); }); w.shy = this.t + 4;
    } else {
      quit(this, a, b); const weak = p < 0.5 ? a : b, strong = weak === a ? b : a; strong.stun = max(strong.stun, 2.5); this.buff(weak, 'spd', 1.4, 4); this.buff(weak, 'def', 0.6, 5);
    }
    this.ev.push({ k: 'bout', win, x: a.x, z: a.z, a: a.i, b: b.i, xp: D.reward(p, win) + (win === 1 ? RT.LV.pay.duel : 0) }); return win;
  };
  // away from him, out of his reach; the own men saw it
  P.slip = function (a, b) {
    quit(this, a, b); const d = hypot(a.x - b.x, a.z - b.z) || 1; b.stun = max(b.stun, 1.4); this.buff(a, 'spd', 1.5, 4); this.buff(a, 'def', 0.7, 4); for (let l = 7; l > 2; l -= 1) { const x = a.x + (a.x - b.x) / d * l, z = a.z + (a.z - b.z) / d * l; if (this.clear(a.x, a.z, x, z, 1, a.lay)) { this.order([a.i], { t: 'move', x, z }); break; } }
    near(this, a, 0, q => { this.buff(q, 'dmg', 0.88, 10); }); this.ev.push({ k: 'slip', x: a.x, z: a.z, a: a.i, b: b.i });
  };
  const spoils = RT.spoils; RT.spoils = (S, G, own) => { const o = spoils(S, G, own), n = G.bout ? G.bout.xp : 0; o.bouts = G.bout || null; o.forBouts = round(n * o.f); o.xp += o.forBouts; return o; };

  const BP = (typeof window !== 'undefined' ? window : globalThis).BP; if (typeof document === 'undefined' || !RT.Hud || !RT.Game) return;
  // ================================================================ the prompt ==
  const L = BP.L, H = RT.Hud.prototype, G = RT.Game.prototype, $ = (q, e) => (e || document).querySelector(q), pc = v => round(v * 100), esc = t => String(t).replace(/[<&>]/g, c => '&#' + c.charCodeAt(0) + ';');
  const CSS = `.chal { position: absolute; inset: 0; z-index: 40; overflow: hidden; pointer-events: none; opacity: 0; transition: opacity .18s; } .chal.on { opacity: 1; } .chal.on .mid button, .chal.on .mid .fk { pointer-events: auto; }
.chal::before { content: ''; position: absolute; inset: 0; background: linear-gradient(#0b1214b0, #0b121433 30%, #0b121433 55%, #0b1214d9); }
.chal .who { position: absolute; bottom: 0; top: 0; width: 36vw; background-size: cover; background-repeat: no-repeat; transition: transform .38s cubic-bezier(.16,.9,.3,1); filter: drop-shadow(0 0 20px #000a); }
.chal .who.a { left: 0; background-position: 40% 20%; transform: translateX(-100%); -webkit-mask-image: linear-gradient(90deg, #000 58%, transparent); mask-image: linear-gradient(90deg, #000 58%, transparent); } .chal .who.b { right: 0; background-position: 60% 20%; transform: translateX(100%); -webkit-mask-image: linear-gradient(270deg, #000 58%, transparent); mask-image: linear-gradient(270deg, #000 58%, transparent); } .chal.on .who { transform: none; }
.chal .mid { position: absolute; left: 50%; bottom: calc(var(--u) * 2.2); transform: translateX(-50%); width: min(42vw, calc(var(--u) * 38)); display: flex; flex-direction: column; align-items: center; gap: calc(var(--u) * .7); text-align: center; }
.chal h3 { font: 400 calc(var(--u) * 2.5)/1.15 var(--hand); color: #fff6df; text-shadow: 0 2px 10px #000, 0 0 3px #000; } .chal h3 em { font-style: normal; color: #ff9d86; } .chal h3 b { font-weight: 400; color: #a8f0cc; }
.chal .fk { position: relative; display: flex; align-items: center; gap: calc(var(--u) * 1); padding: calc(var(--u) * .5) calc(var(--u) * 1.9) calc(var(--u) * .5) calc(var(--u) * .7); border: 0; border-radius: calc(var(--u) * .9); color: #fff; cursor: pointer; background: linear-gradient(#b23a22, #741c12); box-shadow: 0 calc(var(--u) * .3) calc(var(--u) * 1.6) #000a, 0 0 calc(var(--u) * 2) #ff5a2a55; text-align: left; } .chal .fk:hover { filter: brightness(1.14); }
.chal .fk kbd { font: 700 calc(var(--u) * 3.1)/1 var(--read); padding: .1em .36em .16em; border-radius: .24em; color: #4a1006; background: linear-gradient(#fff6e0, #f3cf96); box-shadow: inset 0 -.1em 0 #b9854a; } .chal .fk b { display: block; font: 700 calc(var(--u) * 1.6)/1.2 var(--read); } .chal .fk span i { font: 500 calc(var(--u) * 1.08)/1.35 var(--read); color: #ffe3b8; display: block; }
.chal .tm { width: 100%; height: calc(var(--u) * .28); border-radius: 9px; background: #0008; overflow: hidden; } .chal .tm s { display: block; height: 100%; background: #ffd79a; transform-origin: 0 50%; }
.chal .odds { display: flex; flex-wrap: wrap; white-space: nowrap; align-items: stretch; justify-content: center; gap: calc(var(--u) * .6); font: 500 calc(var(--u) * 1.08)/1.3 var(--read); } .chal .odds div { padding: calc(var(--u) * .45) calc(var(--u) * .9); border-radius: calc(var(--u) * .6); background: #0b1214d0; display: flex; align-items: center; gap: .5em; } .chal .odds b { font-size: 1.3em; } .chal .odds .od-lo b { color: #ff9d86; } .chal .odds .od-ok b { color: #ffe08a; } .chal .odds .od-hi b { color: #a8f0cc; } .chal .odds img, .chal .odds .ic { width: 1.6em; height: 1.6em; }
.chal .bt { display: flex; gap: calc(var(--u) * .5); } .chal .bt button { font: 600 calc(var(--u) * 1.05)/1.2 var(--read); color: #f3f1e6; padding: .45em .9em; border: 0; border-radius: .6em; background: #0b1214d0; cursor: pointer; } .chal .bt button:hover { background: #24474a; } .chal .bt .no { color: #b8c4be; font-weight: 500; }
body.chalk #hud .cards, body.chalk #hud .own, body.chalk #hud .cmd, body.chalk #hud .calls, body.chalk #hud .say, body.chalk #hud .right { opacity: 0 !important; pointer-events: none; } body.clash #hud { opacity: 0; pointer-events: none; transition: opacity .22s; }
@media (max-width: 820px), (max-height: 480px) { .chal .mid { width: 62vw; gap: calc(var(--u) * .45); bottom: calc(var(--u) * .8); } .chal h3 { font-size: calc(var(--u) * 2.1); } .chal .who { width: 30vw; } } @media (prefers-reduced-motion: reduce) { .chal .who { transition: none; transform: none !important; } }`;
  const HOST = () => RT.byId && RT.hosted && !RT.hosted.noDuel;
  let ask = null, css = 0, wait = null;
  const say = (m, give) => { try { parent.postMessage(Object.assign({ sgBattle: 1 }, m), '*', give || []); } catch (e) { /* nobody there */ } };

  // which of two that just met is the player's; null when it is not his fight
  const mine = (S, e) => { const a = S.units[e.a], b = S.units[e.b]; return RT.vs(a.side) === RT.vs(b.side) ? null : RT.vs(a.side) ? [b, a] : [a, b]; };
  H.challenge = function (e) {
    const g = this.G, S = g.S, q = mine(S, e); if (!q || !HOST() || ask || g.bouting || g.menu || g.over || g.film || g.cine && g.cine.t < g.cine.T || g.mode === 'turn' || !D.offer(S, q[0], q[1])) return false;
    const [a, b] = q, c = D.card(S, a, b); if (c.me.uid === undefined || c.foe.uid === undefined) return false; S.bouts.n++; S.bouts.last = S.t; if (!css) { css = 1; const s = document.createElement('style'); s.textContent = CSS; document.head.append(s); }
    const G0 = S.gens[a.g], G1 = S.gens[b.g], n0 = esc(this.name(G0)), n1 = esc(this.name(G1)), up = c.p < 0.5, x = v => '+' + round(v * (G0.sk ? RT.spoils(S, G0, G0.sk.lv).f : 1)), slip = D.canSlip(S, a), w = pc(c.p);
    const who = up ? L(`<em>${n1}</em> challenges <b>${n0}</b>!`, `<em>${n1}</em>向<b>${n0}</b>挑战！`) : L(`<b>${n0}</b> challenges <em>${n1}</em>!`, `<b>${n0}</b>向<em>${n1}</em>挑战！`);
    const el = document.createElement('div'); el.className = 'chal'; el.innerHTML = `<div class="who a" style="${RT.art(G0.id)}"></div><div class="who b" style="${RT.art(G1.id)}"></div><div class="mid"><h3>${who}</h3>
<button class="fk"><kbd>F</kbd><span><b>${L('Fight it yourself', '亲自应战')}</b><i>${L(`Win ${x(D.reward(c.p, 1) + RT.LV.pay.duel)} experience`, `取胜得 ${x(D.reward(c.p, 1) + RT.LV.pay.duel)} 经验`)}${c.under ? L(` · hold out ${c.limit} s ${x(D.pay.hold)}`, ` · 撑过 ${c.limit} 秒得 ${x(D.pay.hold)}`) : ''}</i></span></button><div class="tm"><s></s></div>
<div class="odds"><div class="od-${w < 35 ? 'lo' : w < 60 ? 'ok' : 'hi'}">${L('Left to the computer:', '交给电脑：')} <b>${w}%</b> ${L('to win', '胜算')}</div>${c.me.hp < 0.6 ? `<div class="od-lo">${L('Your health', '我方体力')} <b>${pc(c.me.hp)}%</b></div>` : ''}${c.foe.hp < 0.6 ? `<div class="od-hi">${L('Enemy health', '敌方体力')} <b>${pc(c.foe.hp)}%</b></div>` : ''}</div>
<div class="bt"><button class="let">${L('Let them fight', '任其自战')}</button>${slip ? `<button class="slip"><kbd>G</kbd> ${L('Slip away', '避战脱身')}</button>` : ''}<button class="no">${L('Not again in this battle', '本场不再询问')}</button></div></div>`;
    $('#hud').append(el); document.body.classList.add('chalk'); void el.offsetWidth; el.classList.add('on'); ask = { el, a, b, c, t: 0, slip, g, n: [n0, n1] }; g.crawl = D.crawl; g.goto(S.duels.length && a.duel ? a.duel.x : a.x, a.duel ? a.duel.z : a.z, min(g.g.d, 9)); BP.snd.play('horn', 0.8); BP.snd.play('drum', 0.9);
    el.addEventListener('pointerdown', ev => ev.stopPropagation()); $('.fk', el).onclick = () => H.answer('fight'); $('.let', el).onclick = () => H.answer(''); $('.no', el).onclick = () => { S.bouts.no = 1; H.answer(''); }; if (slip) $('.slip', el).onclick = () => H.answer('slip'); return true;
  };
  H.answer = function (k) {
    const q = ask; if (!q) return; ask = null; const g = q.g, S = g.S; document.body.classList.remove('chalk'); q.el.classList.remove('on'); setTimeout(() => q.el.remove(), 260); g.crawl = 0; if (!q.a.on || !q.b.on || S.over) return; if (k === 'slip') { S.slip(q.a, q.b); return; } if (k !== 'fight') { BP.sfx('page', 1); return; }
    // the camera dives at the two; then the page above gets the last picture and cuts it in two (js/duel-cut.js)
    g.bouting = 1; g.held = q; g.crawl = 0.06; q.cam = { d: g.g.d, pit: g.g.pit }; g.g.d = D.dive.d; g.g.pit = D.dive.pit; document.body.classList.add('clash'); BP.snd.play('great', 0.9); const look = [...q.el.querySelectorAll('.who')].map(e => getComputedStyle(e).backgroundImage);
    setTimeout(async () => { if (g.held !== q) return; hush(1); g.bouting = 2; g.crawl = 0; const shot = await still(g); if (g.held !== q) return; say({ duel: q.c, shot, look }, shot ? [shot] : []); wait = setTimeout(() => H.fought(null), 6000); }, D.dive.ms);
  };
  const hush = on => { try { const s = SG.Sfx; if (!s || !BP.snd.on) return; s.setMusic(!on); if (!on) BP.snd.music('battle'); } catch (e) { /* no sound */ } };
  // the battle as it stands on the screen, at most 1600 wide
  const still = async g => { try { g.R.render(g.scene, g.cam); const c = document.createElement('canvas'), k = min(1, 1600 / g.cv.width); c.width = round(g.cv.width * k); c.height = round(g.cv.height * k); c.getContext('2d').drawImage(g.cv, 0, 0, c.width, c.height); return await createImageBitmap(c); } catch (e) { return null; } };
  // the answer of the page above: null = the fight could not be shown, they go on by themselves
  H.fought = function (r) {
    clearTimeout(wait); const g = window.G, q = g && g.held; if (!q) return; g.held = null; g.bouting = 0; g.last = 0; hush(0); g.crawl = 0; document.body.classList.remove('clash'); if (q.cam) { g.g.d = q.cam.d; g.g.pit = q.cam.pit; } for (const k in g.hud.held || {}) g.hud.held[k] = 0; if (r && (r.win === 1 || r.win === 0 || r.win === -1)) g.S.bout(q.a, q.b, Object.assign({ p: q.c.p }, r)); try { focus(); } catch (e) { /* not allowed */ }
  };
  addEventListener('message', e => { if (e.source !== parent || !e.data || !e.data.sgDuel) return; const r = e.data.sgDuel; if (r.ack) clearTimeout(wait); else H.fought(r.fail ? null : r); });
  addEventListener('keydown', e => { const g = window.G; if (g && g.bouting) { e.stopImmediatePropagation(); e.preventDefault(); return; } if (!ask) return; const k = e.code; if (k === 'KeyF' || k === 'Enter') { if (!e.repeat && ask.t > 0.25) H.answer('fight'); } else if (k === 'KeyG' && ask.slip) H.answer('slip'); else if (k === 'Escape') H.answer(''); else return; e.stopImmediatePropagation(); e.preventDefault(); }, true);

  // ================================================================ time ==
  const frame = G.frame; G.frame = function (ms) { if (this.bouting > 1) { this.last = 0; return; } return frame.call(this, ms); };
  const tick = G.tick; G.tick = function (dt) {
    if (ask && ask.g === this) { const q = ask; if (!this.paused) q.t += dt; const s = $('.tm s', q.el); if (s) s.style.transform = `scaleX(${cl(1 - q.t / D.ask, 0, 1)})`; if (q.t >= D.ask || !q.a.on || !q.b.on || !q.a.duel || this.menu || this.over) H.answer(''); }
    return tick.call(this, dt);
  };
  const show = G.show; G.show = function (e) {
    const r = show.call(this, e); if (e.k === 'duel' && this.hud) this.hud.challenge(e);
    else if (e.k === 'bout' && this.hud) { const S = this.S, n = i => this.hud.name(S.gens[S.units[i].g]), a = n(e.a), b = n(e.b); this.hud.say(e.win === 1 ? L(`${a} wins the duel! His men take heart`, `${a}单挑得胜，全军振奋！`) : e.win === 0 ? L(`${a} is beaten by ${b}`, `${a}败于${b}之手`) : L(`Neither falls: ${a} and ${b} step back`, `${a}与${b}不分胜负，各自退开`)); if (e.win === 1) { this.fx.ring(e.x, e.z, 3.2, [1, 0.85, 0.5], 0.9); BP.snd.play('win', 0.6); } this.shake = min(1, (this.shake || 0) + 0.4); }
    else if (e.k === 'slip' && this.hud) this.hud.say(L(`${this.hud.name(this.S.gens[this.S.units[e.a].g])} slips away`, `${this.hud.name(this.S.gens[this.S.units[e.a].g])}避而不战，脱身而去`));
    return r;
  };
  RT.asking = () => ask;
})();
