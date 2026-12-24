'use strict';
/* Battle prototype - sound: the game's own music and effects, a few calls and nothing else. */
(function () {
  const BP = window.BP, S = () => window.SG && SG.Sfx, MAP = { click: 'click', horn: 'horn', drum: 'fx-seal', magic: 'magic', crit: 'crit', finisher: 'finisher', win: 'win', lose: 'lose', page: 'ui-page', spark: 'fx-good', danger: 'horn', great: 'fx-great', coin: 'ui-coins', stamp: 'ui-stamp', arrow: 'item-twang', clash: 'hit', charge: 'march', ult: 'finisher', rout: 'fx-miss', dash: 'item-whoosh-pole', break: 'item-clank-plate', gate: 'rock', plan: 'fx-seal', fire: 'fire', buff: 'item-chime', slash: 'item-ring-blade', hover: 'ui-hover' };
  let kind = '', unl = 0; const last = {};
  const X = BP.snd = {
    on: BP.read('snd', 1) !== 0,
    play(n, v, o) { const s = S(); if (!X.on || !s || !unl) return; const t = performance.now(), k = MAP[n] || n; if (last[k] && t - last[k] < 55) return; last[k] = t; try { s.play(k, v === undefined ? 0.6 : v, Object.assign(n === 'danger' ? { pitch: 0.7 } : {}, o)); } catch (e) { /* a missing sound never stops the battle */ } },
    music(k) { kind = k; const s = S(); if (!X.on || !s || !unl) return; try { s.music(k, 'han'); } catch (e) { /* ignore */ } },
    toggle() { X.on = !X.on; BP.save('snd', X.on ? 1 : 0); const s = S(); try { s.setSound(X.on); s.setMusic(X.on); } catch (e) { /* ignore */ } if (X.on) X.music(kind || 'title'); },
    // a short battle cry with the general's name behind it: the game's own voices
    cry(id) { if (!X.on || !unl || !SG.VoiceCry) return; try { const w = BP.WHO[id], f = /himiko|zenobia|trieu|waluburg|caiyan|amanikhalika/.test(id), s = S(), ctx = s.context && (s.context.currentTime !== undefined ? s.context : typeof s.context === 'function' ? s.context() : null); if (!ctx) return; const d = SG.VoiceCry.render(w.war > 85 ? 'roar' : w.war > 60 ? 'shout' : 'cheer', SG.VoiceCry.voiceOf({ sex: f ? 'f' : 'm', temper: w.war > 60 ? 'martial' : '', pitchK: 0.9 + (id.length % 5) * 0.05 }), id.length * 7 + 3); if (!d || !d.length) return; const b = ctx.createBuffer(1, d.length, SG.VoiceCry.SR); b.copyToChannel(d, 0); const n = ctx.createBufferSource(), g = ctx.createGain(); g.gain.value = 0.5; n.buffer = b; n.connect(g); g.connect(ctx.destination); n.start(); } catch (e) { /* ignore */ } }
  };
  BP.sfx = (n, v, vol) => X.play(n, (vol === undefined ? 0.6 : vol) * 0.6, { pitch: 0.92 + Math.random() * 0.16 });
  const un = () => { if (unl) return; unl = 1; const s = S(); if (!s) return; try { s.init && s.init(); s.unlock(); s.setSound(X.on); s.setMusic(X.on); s.setMusicVolume && s.setMusicVolume(0.55); } catch (e) { /* ignore */ } if (kind) X.music(kind); }; addEventListener('pointerdown', un, true); addEventListener('keydown', un, true);
})();
