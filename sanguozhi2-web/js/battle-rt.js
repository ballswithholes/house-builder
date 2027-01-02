'use strict';
/* ==========================================================================
   三国志-霸王的世界 · 网页版 · 即时会战（SG.BattleRT）

   一场攻城战在自己的页面里打（battle/index.html，放在一只 iframe 里）：大地图停下来等，战场独占显卡；打完把结果写回这一局。
     SG.BattleRT.run(s, playerSide) → Promise       s 与 SG.Conquest.prepare 所得相同；打完写好 s.attackerWon、s.routed、s.progress、各人兵力与军粮，其后照旧 SG.Conquest.apply(s)
                                                    打不开（超时、浏览器不支持）时抛错，调用者改由电脑结算
     .warm()                                        行军动画期间先把页面备好，少等几秒
     .sally(s)                                      电脑的守军出不出城野战（s.open；玩家守城时由玩家自己选）
     .letter(s, playerSide)  .settle(s, out)        去信与回信（测试用）
     .on                                            false = 不用（?turns=1 用搁置的回合制战场）
   一名小兵代表多少人由最大的一支部队定（至多十人一队），所以小仗大仗都看得清，十几万人的会战也不多一个人影。
   战场页只收发纯数据；收信只认自己开的那一页。
   ========================================================================== */
(function () {
  const SG = window.SG; if (!SG || typeof document === 'undefined') return;
  const STEP = [50, 100, 150, 200, 250, 300, 400, 500, 750, 1000], DAY = 20;   // 战场上二十秒约抵一日
  const en = t => { try { return SG.I18n && SG.I18n.isEn() ? SG.I18n.t(t) : t; } catch (e) { return t; } }, names = t => ({ zh: t, en: en(t) }), G = () => SG.G, sum = (L, f) => L.reduce((a, x) => a + f(x), 0), clamp = (v, a, b) => Math.max(a, Math.min(b, v));
  const hash = t => { let h = 2166136261; for (let i = 0; i < t.length; i++) { h ^= t.charCodeAt(i); h = Math.imul(h, 16777619); } return h >>> 0; };
  const full = u => { try { return u ? new URL(u, document.baseURI).href : u; } catch (e) { return u; } };

  // -------------------------------------------------------------- 去信：谁带着什么来 --
  // 兵种：骑 → 骑，弓弩 → 弓；步兵分持盾与持枪两样（同一个人总是同一样）
  const SORT = { cav: 'horse', arc: 'bow' }, SHIELD = { legion: 1, teng: 1, mengshi: 1 };
  function troopOf(x) { const A = SG.Arms, d = A && A.enabled !== false && A.def ? A.def(x) : null; if (!d) return x.war >= 75 ? 'horse' : 'spear'; return SORT[d.base] || (SHIELD[d.id] || hash(x.name + '#shield') & 1 ? 'shield' : 'spear'); }
  // 一名小兵的强弱（1 = 寻常）：训练、主将武力，再乘战斗公式里的攻与防（官职与主将、羁绊、光环、特技、兵种；js/battle-math.js，人物菜单上的数字与它同源）。
  // host：同一方出战的人（主将在前）；都算在一处，羁绊与光环才数得到
  // 装备另行带去（gear），这里不算它
  const bare = f => { const I = SG.Items, e = I && I.enabled; if (!I) return f(); I.enabled = false; try { return f(); } finally { I.enabled = e; } };
  const gear = x => { try { return SG.Gear.sheet(x) || undefined; } catch (e) { return undefined; } };   // 身上各项合计（攻击 +12 …），规则在 design-v4/battle4/gear.js
  const kit = x => { try { return SG.Gear.equipped(x).length && SG.ItemArt && SG.ItemArt.url ? SG.ItemArt.url('han_zhajia') : ''; } catch (e) { return ''; } };   // 一身装备合计的图：总是同一件铁甲，不与他的名品相混
  const might = (x, host, siege) => bare(() => might0(x, host, siege));
  function might0(x, host, siege) {
    const o = { k: 1, a: 1, d: 1 }; let q = (0.55 + (x.war || 0) / 220) * (0.7 + (x.training || 0) / 330) / 0.80;
    try { const E = SG.Mods && SG.Mods.eff; if (E) q = (0.55 + E(x, 'war') / 220) * (0.7 + (x.training || 0) / 330) / 0.80; } catch (e) { /* 用本来的武力 */ }
    try {
      if (SG.Mods && SG.Mods.unitPreview) {
        const U = (host && host.length ? host : [x]).map((y, i) => ({ gen: y, side: 0, alive: true, formation: y.formation | 0, morale: 70, confused: 0, commander: i === 0, troops: y.troops, troops0: y.troops, x: 0, y: 0 }));
        const r = SG.Mods.unitPreview(x, { model: { commander: () => U[0], units: U } }); if (r.atkMul > 0 && r.defMul > 0) { o.a = r.atkMul; o.d = r.defMul; }
      }
    } catch (e) { /* 没有这些模块也能打 */ }
    const Gw = SG.Growth; if (Gw && Gw.warK && Gw.on()) q *= Gw.warK(x, siege ? { siege: 1 } : null);   // 治世：兵学、精装与兵种技艺
    o.k = clamp(q * o.a * o.d, 0.5, 2.2); return o;
  }
  function pictures(x) {
    const P = SG.PaintChar, o = {}; try { if (P && P.has(x)) { o.face = P.face(x, 176); o.art = P.face(x, 512); } else if (SG.Portrait) o.face = SG.Portrait.url(x, { size: 176 }); } catch (e) { /* 没有头像也能打 */ }
    return o;
  }
  // 身上的名器：即时战里的效用（item.ability.rt，数值与文字出自 design-v4/items/relic-rt.js；规则在 design-v4/battle4/relics.js）。驾驭不住的减半，拿不动的没有
  const TINT = { common: [0.75, 0.78, 0.82], uncommon: [0.5, 0.95, 0.6], rare: [0.42, 0.72, 1], epic: [0.78, 0.48, 1], legendary: [1, 0.72, 0.25] };
  const halve = f => { const o = Object.assign({}, f); for (const k of ['b', 'd', 'h', 'max', 'c']) if (typeof o[k] === 'number') o[k] /= 2; if (o.v) o.v = 1 + (o.v - 1) / 2; return o; };
  function relics(x) {
    const out = []; try {
      for (const q of SG.Gear.equipped(x)) {
        const it = q.item, rt = it.ability && it.ability.rt; if (!rt || q.req === 'none' || q.req === 'polOnly') continue; const n = names(it.name);
        out.push({ id: it.id, n: [n.en, n.zh], slot: q.slot, rar: it.rarity, fx: q.req === 'half' ? rt.fx.map(halve) : rt.fx, say: rt.say, half: q.req === 'half' ? 1 : 0, col: TINT[it.rarity] || TINT.rare, pic: SG.ItemArt && SG.ItemArt.url ? SG.ItemArt.url(it.id) : '' });
      }
    } catch (e) { /* 没有装备模块也能打 */ }
    return out;
  }
  const rivals = (x, L) => { try { const E = SG.Engage; return E && E.isRival ? L.filter(y => E.isRival(x, y)).map(y => y.id) : []; } catch (e) { return []; } };
  const late = u => typeof u === 'string' && u.includes('#ch-');   // 合并发布时头像还在路上
  async function letter(s, me) {
    letter.late = null; const g = G(), P = SG.Progress, sides = [s.atk, s.def], all = s.atk.concat(s.def), top = Math.max(1, ...all.map(x => x.troops)), men = STEP.find(v => top / v <= 10) || 1000, c = s.target, year = g.year || 208;
    try { const P = SG.PaintChar, L = all.filter(x => !(P && P.has(x))); if (L.length && SG.Portrait && SG.Portrait.preload) { let done = 0; const all1 = SG.Portrait.preload(L, { size: 176 }).then(() => { done = 1; }); await Promise.race([all1, new Promise(r => setTimeout(r, 4000))]); if (!done) letter.late = all1.then(() => L.map(x => ({ uid: x.id, face: full(pictures(x).face || '') }))); } } catch (e) { /* 先用矢量的 */ }
    const pic = new Map(all.map(x => [x, pictures(x)])); for (let i = 0; i < 25 && all.some(x => late(pic.get(x).face) || late(pic.get(x).art)); i++) { await new Promise(r => setTimeout(r, 80)); for (const x of all) if (late(pic.get(x).face) || late(pic.get(x).art)) pic.set(x, pictures(x)); }
    const gens = []; sides.forEach((L, side) => L.forEach((x, i) => {
      if (!(x.troops > 0)) return; const born = x.born || 0, p = pic.get(x), n = names(x.name), mt = might(x, L, side === 0 && !s.open); if (P && P.ensure) P.ensure(x);
      gens.push({ uid: x.id, side, key: SG.PaintChar && SG.PaintChar.WHO ? SG.PaintChar.WHO[x.name] || '' : '', zh: n.zh, en: n.en, war: x.war | 0, intel: x.intel | 0, sex: x.sex === 'f' || x.female ? 'f' : 'm', old: born && year - born > 58 ? 1 : 0, troop: troopOf(x), troops: x.troops, k: +mt.k.toFixed(3), a: +mt.a.toFixed(3), d: +mt.d.toFixed(3),
        xp: x.exp | 0, bow: SG.Skills4 ? SG.Skills4.who(x).troop : '', r: SG.Skills4 && x.faction === g.player ? SG.Skills4.page(x).r : P && P.ranks ? P.ranks(x) : null, fill: x.faction !== g.player, learn: SG.Mods && SG.Mods.exp ? SG.Mods.exp(x, 1000) / 1000 : 1, face: full(late(p.face) ? '' : p.face), art: full(late(p.art) ? '' : p.art), lead: i === 0, ruler: g.isRuler(x), relics: relics(x), st: gear(x), kit: kit(x), riv: rivals(x, side ? s.atk : s.def) });
    }));
    let set = 'c', level = 2; try { const CL = SG.CityLayout, x = CL.ctxFor(g, c, { coastal: false, river: false }); set = SG.PaintCityView.setOf(x); level = clamp(CL.cityLevel(CL.stages(x)), 1, 4); } catch (e) { /* 汉式城池 */ }
    const at = sum(s.atk, x => x.troops), days = s.atkFood / Math.max(1, at / SG.Balance.BattleFoodPerTroops), side = f => (f >= 0 ? Object.assign(names(g.factions[f].name), { sign: SG.PaintMap && SG.PaintMap.charOf ? SG.PaintMap.charOf(g.factions[f], g) : g.factions[f].name[0] }) : { zh: '守军', en: 'The garrison', sign: '' });
    // 在哪里打：野战取两城之间那条路上的地形，攻守城取城外四野（js/battle-ground.js）；取不到就用寻常的地形
    let land = null, place = null; if (s.haven) { try { land = SG.BattleGround ? await SG.BattleGround.haven(s.haven, s.level) : null; } catch (e) { console.warn(e); } if (!land) land = { k: 'haven', n: s.level, seed: 7, trees: [0, 1, 2, 9], dry: 0.1, snow: 0 }; place = names(s.haven.name); } else if (s.lair) { try { land = SG.BattleGround ? await SG.BattleGround.lair(c, s.level) : null; } catch (e) { console.warn(e); } if (!land) land = { k: 'lair', n: s.level, seed: 7, trees: [0, 1, 2, 9], dry: 0.1, snow: 0 }; const n = names(c.name); place = { zh: n.zh + '匪寨', en: 'The lair near ' + n.en }; } else if (SG.BattleGround) try { land = await Promise.race([s.open ? SG.BattleGround.field(s) : SG.BattleGround.outside(c), new Promise(r => setTimeout(r, 6000, null))]); if (land && s.open) { const [a, b] = land.place.map(names); place = b ? { zh: `${a.zh}与${b.zh}之间`, en: `Between ${a.en} and ${b.en}` } : { zh: `${a.zh}城外`, en: `Outside ${a.en}` }; } } catch (e) { console.warn(e); land = null; }
    return { no: 1, scene: s.open ? 'field' : me === 1 ? 'defend' : 'storm', land, place, me, men, set, level, season: ((g.month - 1) / 3 | 0) % 4, city: Object.assign(names(c.name), { def: SG.cityDefense(c) }), sides: [side(s.attacker), side(s.defender)], gens, food: Math.round(days * DAY), how: !BattleRT.seen() };
  }

  // -------------------------------------------------------------- 回信：谁还剩什么 --
  // 倒下的人不都是死了：胜者收拾战场，三成半的伤兵归队；败者只有一成半
  const medic = x => { try { return SG.Gear.battle.heal(x) || 0; } catch (e) { return 0; } };   // 良医良药（青囊书、盖伦 …）：战后多救回一些
  // 伤兵归队 share 成；所得经验与战报里选好的技能写回这个人 → [原来的等级, 所得]
  const back = (x, q, share) => { const had = x.troops, left = clamp(Math.round(q.troops) || 0, 0, had); x.troops = left + Math.round((had - left) * Math.min(0.75, share + medic(x))); if (x.troops < 40) x.troops = 0; };
  const grow = (x, q, won) => { const P = SG.Progress; if (P.note) P.note(x, won, q.gens | 0, q.duels | 0); const from = x.level | 0, r = P.earn ? P.earn(x, q.pay | 0) : P.gain(x, q.pay | 0, 'battle'); if (P.learnRanks && q.r && x.faction === G().player) P.learnRanks(x, q.r); return [from, r]; };
  function settle(s, o) {
    const g = G(), P = SG.Progress, by = new Map(o.gens.map(q => [q.uid, q])), win = o.win === 0 ? 0 : 1; s.attackerWon = win === 0; s.progress = []; s.progressDone = true; const at0 = sum(s.atk, x => x.troops);
    [s.atk, s.def].forEach((L, side) => L.forEach(x => {
      const q = by.get(x.id); if (!q || q.away) return; const won = side === win; back(x, q, won ? 0.35 : s.open && side === 0 ? 0.05 : 0.15); if (q.down || x.troops <= 0) { s.routed.add(x.id); if (q.by !== undefined && g.generals[q.by]) (s.routedBy || (s.routedBy = {}))[x.id] = q.by; }
      if (!P) return; const [from, r] = grow(x, q, won); s.progress.push({ gen: x, side, won, exp: r ? r.exp : 0, from, to: x.level | 0, learned: [], shown: x.faction === g.player ? 1 : 0 });
    }));
    // 吃掉的军粮：按打了多久
    s.atkFood = Math.max(0, s.atkFood - Math.ceil(at0 / SG.Balance.BattleFoodPerTroops * (o.t / DAY))); s.summary = `${g.factions[s.attacker].name}军${s.attackerWon ? '攻陷了' : '未能攻下'}${s.target.name}！`; s.realtime = o; try { if (SG.Events) SG.Events.emit('conquest.resolved', s); } catch (e) { console.error(e); } return s;
  }

  // -------------------------------------------------------------- 战场那一页 --
  let box = null;
  function open() {
    if (box) return box; const el = document.createElement('div'), f = document.createElement('iframe'), b = box = { el, f, say: null, inbox: [] }; el.className = 'sg-rt'; f.className = 'sg-rt-frame'; f.setAttribute('allow', 'autoplay; fullscreen'); f.title = en('会战');
    f.src = 'battle/index.html?lang=' + (SG.I18n && SG.I18n.isEn() ? 'en' : 'zh'); b.on = e => { if (e.source !== f.contentWindow || !e.data || !e.data.sgBattle) return; if (b.say) b.say(e.data); else b.inbox.push(e.data); }; addEventListener('message', b.on); el.append(f); document.body.append(el); return b;
  }
  function shut() { const b = box; if (!b) return; box = null; removeEventListener('message', b.on); b.el.classList.remove('is-on'); setTimeout(() => { b.f.src = 'about:blank'; b.el.remove(); }, 450); }
  // 会战中途亲自应战（战场那边是 design-v4/battle4/challenge.js）：战场停下、隐去，格斗打完再回到原处
  async function duel(b, c, L, m) {
    const S = SG.Sfx, html = document.documentElement, send = m => { if (box === b && b.f.contentWindow) b.f.contentWindow.postMessage({ sgDuel: m }, '*'); }; if (b.duel) return; b.duel = 1; send({ ack: 1 });
    let r = null, cut = null, who = null; try {
      const k = SG.DuelPlug.card(c, u => (b.who || []).find(x => x.id === u), L); if (SG.Game) SG.Game.hold = 0; html.classList.remove('sg-in-battle'); if (S && b.music) S.setMusic(true); window.focus();
      const face = i => (m.look && /^url\(/.test(m.look[i]) ? m.look[i] : ''), one = (x, i) => ({ name: x.en || x.name, art: face(i), color: x.color }); who = { me: one(k.me, 0), foe: one(k.foe, 1) }; cut = SG.DuelCut.open(Object.assign({ shot: m.shot }, who)); html.classList.add('sg-in-duel');
      const bare = () => { clearTimeout(late); return b.duel ? cut.ready() : Promise.resolve(); }, late = setTimeout(bare, SG.DuelPlug.wait); k.ready = bare; k.show = (a, b) => cut.kit(a, b); try { r = await SG.DuelPlug.play(k); } finally { clearTimeout(late); }
    } catch (e) { console.error(e); } finally {
      b.duel = 0; const shown = r && box === b ? SG.DuelCut.back(Object.assign({ win: r.win }, who)) : SG.DuelCut.close(); html.classList.remove('sg-in-duel'); await shown; if (box === b) { html.classList.add('sg-in-battle'); if (SG.Game) SG.Game.hold = 1; if (S && b.music) S.setMusic(false); if (window.sgAskTurn) window.sgAskTurn(true); } send(r || { fail: 1 }); try { b.f.focus(); b.f.contentWindow.focus(); } catch (e) { /* 另一来源 */ }
    }
  }
  function fight(L) {
    return new Promise((ok, no) => {
      const b = open(); let ready = 0, sent = 0, up; b.ready = new Promise(r => { up = r; }); let t = setTimeout(() => fail('timeout'), 60000); const fail = w => { clearTimeout(t); shut(); no(new Error('battle: ' + w)); };
      b.say = m => { if (m.hello && !sent) { sent = 1; clearTimeout(t); t = setTimeout(() => fail('timeout'), 120000); b.f.contentWindow.postMessage({ sgSpec: L }, '*'); } if (m.ready) { ready = 1; up(); clearTimeout(t); b.f.focus(); try { b.f.contentWindow.focus(); } catch (e) { /* 另一来源 */ } } if (m.duel) duel(b, m.duel, L, m); if (m.err) { if (!ready) fail(m.err); else console.warn('battle: ' + m.err); } if (m.over) { clearTimeout(t); shut(); ok(m); } };
      for (const m of b.inbox.splice(0)) b.say(m);
    });
  }

  // 守军出城：战力明显占优、又有敢战之将（或君主亲在）；城防越好越不肯出
  function sally(s) {
    const pow = L => sum(L, x => (x.troops > 0 ? might(x, L).k * x.troops : 0)), a = pow(s.atk), d = pow(s.def), bold = Math.max(0, ...s.def.filter(x => x.troops > 0).map(x => x.war | 0)); if (!(a > 0) || d < a * 1.15 || bold < 72) return false;
    return SG.Random.value() < clamp((d / a - 1) * 0.8 + (bold - 72) / 90 - SG.cityDefense(s.target) / 400, 0.1, 0.7);
  }

  const BattleRT = {
    might, relics,
    on: !/[?&]turns=1/.test(location.search), letter, settle, sally,
    seen() { try { return localStorage.getItem('sg-rt-seen') === '1'; } catch (e) { return false; } },
    warm() { if (this.on) try { open(); } catch (e) { /* 到时再开 */ } }, cool() { if (box && !box.say) shut(); },
    // 上场打一回：tweak 可以改信。返回战场的回信
    async stage(s, playerSide, tweak) {
      const S = SG.Sfx, html = document.documentElement, was = S ? S.musicOn : false; const L = await letter(s, playerSide); if (tweak) await tweak(L); const late1 = letter.late, b = open(); b.who = s.atk.concat(s.def); b.music = !!(S && was); html.classList.add('sg-in-battle'); if (window.sgAskTurn) window.sgAskTurn(true); void b.el.offsetWidth; b.el.classList.add('is-on'); if (SG.Game) SG.Game.hold = 1; if (S && was) S.setMusic(false);
      let o; try { const going = fight(L); if (late1) late1.then(F => { if (box === b) (b.ready || Promise.resolve()).then(() => b.f.contentWindow && b.f.contentWindow.postMessage({ sgFaces: F }, '*')); }).catch(() => 0); o = await going; try { localStorage.setItem('sg-rt-seen', '1'); } catch (e) { /* 无存储 */ } } finally { if (SG.Game) SG.Game.hold = 0; html.classList.remove('sg-in-battle'); if (window.sgAskTurn) window.sgAskTurn(false); if (S && was) S.setMusic(true); window.focus(); }
      return o;
    },
    async run(s, playerSide) { return settle(s, await this.stage(s, playerSide)); },
    // 去打不是局中人的对手：海寇的贼巢（js/growth-haven.js）与山里的匪寨（js/growth-lair.js）。B 是对面的人，{ id, name …, foe: 战场上的数值 }，什么也不写回。
    // 胜者伤兵抬回去，六成归队；败者一成半。打不开时抛错，由调用者改作派人去
    HOME: [0.6, 0.15],
    async raid(s, B, foes, name) {
      const foe = new Map(B.map(x => [x.id, x.foe])); Object.assign(s, { def: B, open: true, attacker: G().player, defender: -1, atkFood: 1e6 });
      return this.stage(s, 0, m => { m.food = 1e4; m.city = Object.assign(names(name), { def: 0 }); m.sides[1] = foes; for (const q of m.gens) { const e = foe.get(q.uid); if (e) Object.assign(q, { look: e.look, war: e.war, intel: e.intel, troop: e.troop, troops: e.troops, k: e.k, a: e.a, d: e.d, xp: e.xp, r: e.r, late: e.late, lead: e.lead, ruler: false, fill: true, learn: 1, relics: [], st: undefined, kit: '' }); } });
    },
    // 自家的人各自领回伤兵、经验与技能 → { win, had 去时多少兵, left 对面还活着多少, all, up 升了级的 }
    homeward(L, B, o) {
      const by = new Map(o.gens.map(q => [q.uid, q])), win = o.win === 0, had = sum(L, x => x.troops), all = sum(B, x => x.troops), left = sum(B, x => { const q = by.get(x.id); return !q || q.away ? x.troops : clamp(q.troops | 0, 0, x.troops); }), up = [];
      for (const x of L) { const q = by.get(x.id); if (!q || q.away) continue; back(x, q, this.HOME[win ? 0 : 1]); if (SG.Progress) { const [from] = grow(x, q, win); if ((x.level | 0) > from) up.push(x); } } return { win, had, left, all, up, killed: 1 - left / Math.max(1, all) };
    },
    // 出海破贼巢：k 哪一处，a 从哪座港，L 哪几位
    async haven(k, a, L) {
      const v = SG.Sea.haven(k), B = SG.Sea.band(k), o = await this.raid({ atk: L, target: a, haven: v, level: v.n }, B, { zh: '海寇', en: 'Pirates', sign: '寇' }, v.name); return this.landed(k, a, L, B, o);
    },
    landed(k, a, L, B, o) { const h = this.homeward(L, B, o); return Object.assign(SG.Sea.stormed(G().player, k, a, L, { win: h.win, killed: h.killed, freed: o.freed }), { lost: h.had - sum(L, x => x.troops), freed: !!o.freed, quit: o.why === 'quit', up: h.up }); },
    // 上山破匪寨：c 哪座城外，L 哪几位。寨主倒下众人便降，活着的有一些跟着走
    async lair(c, L) {
      const n = SG.Lair.level(c), B = SG.Lair.band(c), o = await this.raid({ atk: L, target: c, lair: true, level: n }, B, { zh: '山贼', en: 'Bandits', sign: '寇' }, c.name), h = this.homeward(L, B, o), lost = h.had - sum(L, x => x.troops);
      return Object.assign(SG.Lair.stormed(G().player, c, L, { win: h.win, killed: h.killed, left: h.left, goods: !!o.goods, yield: !!o.yield }), { lost, quit: o.why === 'quit', up: h.up });
    },
    // 大阅：自家的将军分两队比试，人人同样的六名军士；不死人、不损兵，什么也不写回（js/growth-exp.js 记经验）
    async review(T, c) {
      const f = G().player, mk = L => L.map(x => Object.assign(Object.create(x), { troops: 3000, training: 80 })), s = { atk: mk(T[0]), def: mk(T[1]), open: true, attacker: f, defender: f, target: c, atkFood: 1e6, review: 1 };
      const o = await this.stage(s, 0, L => { L.men = 500; L.food = 1e4; L.noDuel = 1; L.sides = [Object.assign(names('青龙队'), { sign: '青' }), Object.assign(names('朱雀队'), { sign: '朱' })]; for (const q of L.gens) q.learn = (q.learn || 1) * .6; });
      const v = q => (q.gens | 0) * 3 + (q.duels | 0) * 4 + (q.kills | 0) * .2 + ((o.gens.indexOf(q) >= 0 && T[o.win === 0 ? 0 : 1].some(x => x.id === q.uid)) ? 5 : 0), best = o.gens.slice().sort((a, b) => v(b) - v(a))[0]; return { win: o.win === 0 ? 0 : 1, best: best ? best.uid : T[0][0].id, quit: o.why === 'quit', gens: o.gens };
    },
  };
  BattleRT.troopOf = troopOf; SG.BattleRT = BattleRT;
})();
