'use strict';
/* ==========================================================================
   Time belongs to the defenders. The attackers win by taking the palace or by bringing down the leader of the city; when the time is up the city stands.
   How long: in 96 battles between equal armies no attack that succeeded took longer than 6:11, half of them 4:08. A person gives orders more slowly: 8 minutes.
   At zero nobody loses a palace that is half won: as long as the bar is not empty or attackers stand on the square, the fight goes on (overtime, 90 seconds at most
   for those who only stand there). Measured with: SEC=700 check/win.sh 1 8 "3 7 8 9"
   ========================================================================== */
(function () {
  const G0 = typeof window !== 'undefined' ? window : globalThis, RT = G0.RT, P = RT.Sim.prototype, { max } = Math, hypot = (a, b, c = 0) => Math.sqrt(a * a + b * b + c * c);
  RT.LIMIT = { storm: [600, 480, 420], hold: 480, over: 90 };        // weaker, equal, stronger defenders; when a person holds the city
  RT.CHIEF = 'caocao'; const cn = () => (RT.HEROES[RT.CHIEF] || {}).en || 'the governor', cz = () => (RT.HEROES[RT.CHIEF] || {}).zh || '太守';
  Object.assign(P, {
    // how long the attackers have altogether (0 = no limit: the open field)
    limit() { const g = this.W.goal; return !g ? 0 : this.aiSide === g.own ? RT.LIMIT.storm[this.hard < 0.9 ? 0 : this.hard > 1.1 ? 2 : 1] : RT.LIMIT.hold; },
    left() { return max(0, this.limit() - this.t); },
    // the leader of the city: Cao Cao, or whoever guards the palace
    chief() { const g = this.W.goal; if (!g) return null; if (this.chf === undefined) { const L = this.gens.filter(q => q.side === g.own); const q = L.find(q => q.id === RT.CHIEF) || L.find(q => q.reserve > 100); this.chf = q ? q.lead : -1; } return this.chf < 0 ? null : this.units[this.chf]; }
  });
  // sent out together with others the leader stays in with his men; ordered alone he goes
  const order = P.order; P.order = function (ids, o) {
    const g = this.W.goal, c = g && (o.t === 'move' || o.t === 'amove' || o.t === 'attack') ? this.chief() : null; if (!c || !c.on || c.x < this.W.wallX || !this.hand(c) || !ids.includes(c.i)) return order.call(this, ids, o);
    const t = o.t === 'attack' && o.way === undefined ? this.units[o.tgt] : o, U = this.units, rest = ids.filter(i => U[i].g !== c.g); if (!t || !(t.x < this.W.wallX - 0.5) || !rest.some(i => U[i].on)) return order.call(this, ids, o);
    this.ev.push({ k: 'stay', u: c.i }); return order.call(this, rest, o);
  };
  const judge = P.judge; P.judge = function () {
    if (this.W.goal && !this.over) { const c = this.chief(), k = c && c.on ? c.hp / c.hp0 : 1, n = k < 0.25 ? 2 : k < 0.55 ? 1 : 0; if (n > (this.woe || 0)) this.ev.push({ k: 'woe', u: c.i, n }); if (n !== this.woe) this.woe = k > 0.7 ? 0 : Math.max(n, this.woe || 0); }
    judge.call(this); const q = this.W.goal; if (this.over || !q) return; const end = (win, why) => { this.over = { win, why }; this.ev.push({ k: 'over', win, why }); }, c = this.chief(); if (c && !c.on) return end(1 - q.own, 'chief');
    const T = this.limit(), l = T - this.t; for (const s of [120, 60, 30]) if (l <= s && l > s - 1 && this.tick !== s) { this.tick = s; this.ev.push({ k: 'hour', left: s }); }
    if (l > 0) return; let a = 0; this.around(q.x, q.z, q.r, u => { if (u.on && u.side !== q.own && hypot(u.x - q.x, u.z - q.z) < q.r) a++; }); if ((this.cap || 0) > 0.01 || a && l > -RT.LIMIT.over) { if (!this.late) { this.late = 1; this.ev.push({ k: 'hour', left: 0 }); } return; } end(q.own, 'time');
  };

  // ================================================================ what one sees of it ==
  const BP = G0.BP, H = RT.Hud && RT.Hud.prototype, G = RT.Game && RT.Game.prototype; if (!H || !RT.SCENES) return; const L = BP.L, $ = (q, e) => (e || document).querySelector(q), S0 = RT.SCENES, at = S => { const c = S.chief(); return c ? c.on ? Math.max(0, c.hp / c.hp0) : 0 : 1; }, go = S => { const c = S.chief(); return c ? [c.x, c.z, 13] : [S.W.goal.x, S.W.goal.z, 15]; };
  RT.chiefGoals = () => { for (const k of ['storm', 'defend']) S0[k].goals = S0[k].goals.filter(q => !q.who);
    S0.storm.goals.push({ k: 'chief', who: 1, name: [`Or bring down ${cn()}`, `或击败${cz()}`], what: ['The leader of the city stands before the palace. If the leader falls, it surrenders', `${cz()}是守城主将，镇守殿前。主将一败，全城归降`], go, at: S => 1 - at(S) });
    S0.defend.goals.push({ k: 'chief', who: 1, keep: 1, name: [`Protect ${cn()}`, `保护${cz()}`], what: [`You lead the city as ${cn()}. If the leader falls, it is lost`, `${cz()}是守城主将，主将一败，城池即失`], go, at }); }; RT.chiefGoals();
  const set = H.setGoals; H.setGoals = function () { set.call(this); RT.scn().goals.forEach((q, i) => { if (q.who) { const p = $('.pic', this.gl[i]), f = document.createElement('span'); f.className = 'pic who'; f.style.cssText = this.face(RT.CHIEF); p.replaceWith(f); } }); };
  const slow = H.slow; H.slow = function () {
    slow.call(this); const S = this.G.S, T = S.limit(), c = $('.clock'); if (!T) { c.className = 'clock'; return; } const l = Math.ceil(S.left()), t = l > 0 ? Math.floor(l / 60) + ':' + String(l % 60).padStart(2, '0') : L('Overtime', '决胜时刻'); if (c.textContent !== t) c.textContent = t; const k = 'clock' + (l <= 0 ? ' late over' : l <= 60 ? ' late' : l <= 120 ? ' soon' : ''); if (c.className !== k) c.className = k;
    c.dataset.tip = RT.me ? L('Hold out this long', '坚守至此刻') : L('Time left', '剩余时间'); c.dataset.sub = L('When it is up the city stands. While attackers hold the palace square, the fight goes on', '时限一到，守军获胜；若攻方仍据殿前，则战至分晓');
  };
  const show = G.show; G.show = function (e) {
    if (e.k === 'stay') { if (this.hud && !(this.t < this.stay)) { this.stay = this.t + 25; this.hud.say(L(`${cn()} stays inside: if he falls, the city falls. Order him alone to send him out`, `${cz()}留守城中：主将若败，全城即失。单独下令方可出城`)); } return; }
    if (e.k === 'woe') { const mine = RT.me === this.S.W.goal.own, h = this.hud; if (!h) return; BP.snd.play(mine ? 'danger' : 'drum', 1); h.say(mine ? e.n > 1 ? L(`${cn()} is about to fall! Get him out!`, `${cz()}危在旦夕！速救主将！`) : L(`${cn()} is wounded! Protect him`, `${cz()}负伤！保护主将`) : e.n > 1 ? L(`${cn()} is almost beaten!`, `${cz()}即将落败！`) : L(`${cn()} is wounded! Press on!`, `${cz()}负伤！乘胜追击！`)); const p = h.gl && h.gl[RT.scn().goals.findIndex(q => q.who)]; if (p) { p.classList.remove('woe'); void p.offsetWidth; p.classList.add('woe'); } return; }
    if (e.k !== 'hour') return show.call(this, e); const h = this.hud, d = RT.me; BP.snd.play(e.left === 60 || !e.left ? 'horn' : 'drum', 1); if (e.left <= 60) setTimeout(() => BP.snd.play('drum', 1), 380); if (!h) return;
    h.say(!e.left ? d ? L('Overtime! Throw them off the square!', '决胜时刻！把敌军逐出殿前！') : L('Overtime! Hold the square!', '决胜时刻！守住殿前！') : e.left === 120 ? d ? L('Two minutes more, and the city stands', '再守两分钟，城池可保') : L('Two minutes left', '还剩两分钟') : e.left === 60 ? d ? L('One more minute!', '再守一分钟！') : L('One minute left! To the palace!', '最后一分钟！直取宫城！') : L('Thirty seconds!', '最后三十秒！'));
  };
  // one sentence that says how it ended
  RT.why = S => { const w = S.over && S.over.why, me = RT.me, won = S.over && S.over.win === me; return w === 'chief' ? me ? L(`${cn()} has fallen, and the city with him`, `${cz()}战败，全城失守`) : L(`${cn()} is beaten, the city surrenders`, `${cz()}兵败，全城归降`) : w === 'time' ? won ? L('Time is up, they lift the siege', '时限已到，敌军解围而去') : L('Time is up, the siege has failed', '时限已到，攻城未果') : w === 'palace' ? won ? L('The palace is taken', '宫城已克') : L('They hold the palace', '宫城落入敌手') : ''; };
})();
