'use strict';
/* ==========================================================================
   Battle kits, second version (design-v4/battle3) - pure data for core.js. No logic that depends on a battle.

   An ability is data: A(name, 中文, shape, cd s, wind-up s, range, size, { foe, ally, self, near, zone, ... }, text)
     shapes: strike one enemy | circle area on the ground | nova around self | cone in front | line R long, W wide |
             dash run R tiles, hits what it touches (thru: rides through, back: away from the nearest enemy) |
             ally one friend | team friends within R | self
     fx on foes: ['dmg',c,'p'|'s',{low,expo,pin,burn}] ['stun',s] ['conf',s] ['pin',s] ['slow',v,s] ['sil',s] ['taunt',s]
                 ['expo',s] ['shake',morale] ['burn',s,c] ['push',tiles] ['pull',tiles] ['weak',v,s] ['soft',v,s] ['drain',v]
     fx on friends: ['heal',c] ['shield',c,s] ['atk',v,s] ['def',v,s] ['spd',v,s] ['mor',v] ['clean'] ['cdr',s] ['ult',v] ['free',s]
     zone: { k:'fire'|'heal'|'fort', s seconds, c per second, def, line }
     'p' = arms (war against war/int), 's' = scheme (int against int/pol). c 0.10 = about 10 % of a unit at equal strength.
   A passive is a list: atk def spd sch heal ctl shake fire ult cdr regen mor0 cap chg (numbers) · ['low',{}] · ['lone',{}] ·
     ['terr','river'|'rough',{}] · ['point',{}] · ['aura',R,{}] · ['awe',R,v] · ['nth',n,fx] · ['first',v] · ['vs','hero',v] ·
     ['rally',v] · ['three',{}] · ['thorn',v] · ['guard',R,v] · ['grow',v,max,'sch'?] · ['kill',fx] · ['stk',v] · ['kite',v] · ['fireproof',v]
   ========================================================================== */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else { root.SG = root.SG || {}; root.SG.BattleKits = factory(); }
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  const A = (n, z, sh, cd, w, r, R, o, d) => Object.assign({ n, z, sh, cd, w, r, R, d: d || '' }, o);
  const P = (n, z, k, d) => ({ n, z, k, d });

  // ================================================================ eight roles ==
  const ROLES = {
    van: { n: 'Vanguard', z: '先锋', a: [
      A('Break Through', '突破', 'dash', 11, 0.3, 4, 4, { foe: [['dmg', 0.085, 'p'], ['push', 0.8]] }, 'Charges 4 tiles into the line.'),
      A('Press On', '乘势', 'self', 13, 0, 0, 0, { self: [['atk', 0.20, 5], ['spd', 0.30, 5]] }, 'Faster and harder for 5 s.'),
      A('Ride Down', '追亡逐北', 'strike', 10, 0.2, 1.8, 0, { foe: [['dmg', 0.085, 'p', { low: 0.6 }], ['shake', 5]] }, 'Much stronger against a unit below 40 % troops.')] },
    cha: { n: 'Champion', z: '猛将', a: [
      A('Heavy Blow', '重斩', 'strike', 9, 0.4, 1.7, 0, { foe: [['dmg', 0.115, 'p'], ['expo', 4]] }, 'Leaves the target exposed.'),
      A('Great Sweep', '横扫', 'cone', 11, 0.4, 0, 2.3, { foe: [['dmg', 0.08, 'p']] }, 'Hits everyone in front.'),
      A('Challenge', '搦战', 'strike', 16, 0.2, 3.2, 0, { foe: [['taunt', 2.5], ['weak', 0.15, 4]], self: [['def', 0.15, 4]] }, 'The enemy officer must answer.')] },
    gua: { n: 'Guardian', z: '铁卫', a: [
      A('Shield Wall', '盾墙', 'team', 13, 0.2, 0, 2.6, { ally: [['shield', 0.055, 5]], self: [['def', 0.20, 5]] }, 'Shields friends close by.'),
      A('Battle Cry', '断喝', 'nova', 14, 0.4, 0, 2.3, { foe: [['taunt', 2], ['shake', 5]] }, 'Enemies nearby must fight the guardian.'),
      A('Shield Slam', '盾击', 'cone', 12, 0.4, 0, 1.9, { foe: [['dmg', 0.055, 'p'], ['stun', 1.1]] }, 'Short stun in front.')] },
    mar: { n: 'Marksman', z: '神射', a: [
      A('Piercing Shot', '贯甲箭', 'line', 10, 0.6, 6.5, 6.5, { foe: [['dmg', 0.095, 'p']] }, 'A long line; step aside to dodge.'),
      A('Arrow Rain', '箭雨', 'circle', 13, 0.7, 5.5, 1.7, { foe: [['dmg', 0.065, 'p'], ['slow', 0.30, 3]] }, 'Slows an area.'),
      A('Fall Back', '且战且退', 'dash', 15, 0, 3, 3, { back: 1, foe: [['slow', 0.4, 2.5]], self: [['atk', 0.12, 4]] }, 'Jumps away from the nearest enemy.')] },
    rai: { n: 'Raider', z: '游骑', a: [
      A('Hit and Run', '掠击', 'dash', 9, 0.1, 4.2, 4.2, { thru: 1, foe: [['dmg', 0.065, 'p'], ['expo', 3]], self: [['spd', 0.25, 3]] }, 'Rides through the enemy and out the other side.'),
      A('Burn Supplies', '劫粮', 'circle', 15, 0.6, 3.5, 1.5, { foe: [['shake', 8], ['slow', 0.25, 3]], zone: { k: 'fire', s: 5, c: 0.009 } }, 'Fire and lost morale.'),
      A('Vanish', '遁形', 'self', 16, 0, 0, 0, { self: [['free', 1.5], ['def', 0.25, 3], ['spd', 0.35, 4]] }, 'Shakes off control and slips away.')] },
    str: { n: 'Strategist', z: '谋士', a: [
      A('Fire Attack', '火计', 'circle', 11, 0.8, 5.5, 1.5, { foe: [['dmg', 0.075, 's']], zone: { k: 'fire', s: 5, c: 0.010 } }, 'Area damage, then fire that the wind can spread.'),
      A('Confusion', '混乱', 'strike', 16, 0.5, 5, 0, { foe: [['conf', 2], ['shake', 5]] }, 'One enemy does nothing useful for 2 s.'),
      A('False Report', '伪报', 'circle', 14, 0.5, 6, 1.8, { foe: [['sil', 2.5], ['weak', 0.18, 5], ['shake', 5]] }, 'No abilities and weaker attacks in an area.')] },
    com: { n: 'Commander', z: '统帅', a: [
      A('Order: Attack!', '令：进击', 'team', 14, 0.3, 0, 3.6, { ally: [['atk', 0.16, 6], ['spd', 0.15, 4]] }, 'Friends around hit harder and move faster.'),
      A('Order: Stand!', '令：坚守', 'team', 15, 0.3, 0, 3.6, { ally: [['def', 0.18, 6], ['mor', 5]] }, 'Friends around hold.'),
      A('Focused Assault', '合围', 'strike', 11, 0.3, 4, 0, { foe: [['dmg', 0.07, 'p'], ['expo', 6]] }, 'Marks one enemy for everyone.')] },
    ste: { n: 'Steward', z: '能臣', a: [
      A('Relief', '救援', 'ally', 9, 0.3, 4.5, 0, { ally: [['heal', 0.075], ['mor', 4]] }, 'Brings stragglers back into one unit.'),
      A('Supply Point', '粮台', 'circle', 18, 0.3, 4, 2.0, { friendly: 1, zone: { k: 'heal', s: 7, c: 0.0085 } }, 'Units inside recover slowly.'),
      A('Steady Words', '安抚', 'team', 16, 0.2, 0, 3.4, { ally: [['clean'], ['mor', 8], ['def', 0.10, 4]] }, 'Removes control and lifts morale.')] },
  };
  const NEXT = { van: 'cha', cha: 'van', gua: 'com', mar: 'rai', rai: 'van', str: 'ste', com: 'gua', ste: 'str' };   // which neighbour role may lend the third ability

  // ================================================================ passives from the 22 traits of js/traits.js ==
  const TRAITS = {
    勇猛: P('Valiant', '勇猛', [['atk', 0.07]], 'Attack +7 %.'),
    铁壁: P('Iron Wall', '铁壁', [['def', 0.08]], 'Defence +8 %.'),
    神速: P('Divine Speed', '神速', [['spd', 0.14]], 'Speed +14 %.'),
    鬼谋: P('Ghost Scheme', '鬼谋', [['sch', 0.10]], 'Schemes +10 %.'),
    火攻: P('Fire Attack', '火攻', [['fire', 0.30], ['sch', 0.04]], 'Own fires burn 30 % hotter.'),
    鼓舞: P('Rally', '鼓舞', [['mor0', 8], ['aura', 3.5, { reg: 0.5 }]], 'Starts with +8 morale; friends nearby recover morale.'),
    统率: P('Command', '统率', [['aura', 3.5, { atk: 0.04, def: 0.04 }]], 'Friends within 3.5 tiles: attack and defence +4 %.'),
    斗将: P('Duelist', '斗将', [['vs', 'hero', 0.10]], '+10 % against units led by an officer with 80+ war.'),
    水战: P('River Warfare', '水战', [['terr', 'river', { atk: 0.18, def: 0.18, spd: 0.6 }], ['atk', 0.02]], 'At home in and beside water.'),
    山战: P('Mountain Warfare', '山战', [['terr', 'rough', { atk: 0.12, def: 0.12, spd: 0.3 }]], 'At home in woods and hills.'),
    突击: P('Assault', '突击', [['first', 0.35]], 'The first blow on a new target hits 35 % harder.'),
    威名: P('Fearsome', '威名', [['awe', 2.5, 0.08]], 'Enemies within 2.5 tiles: attack -8 %.'),
    不屈: P('Unyielding', '不屈', [['low', { atk: 0.12, def: 0.20 }]], 'Below 40 % troops: attack +12 %, defence +20 %.'),
    屯田: P('Military Farm', '屯田', [['regen', 0.0016]], 'Slowly recovers troops all the time.'),
    商才: P('Commerce', '商才', [['ult', 0.12]], 'Well paid troops: the ultimate charges 12 % faster.'),
    筑城: P('Fortifier', '筑城', [['cap', 0.5], ['point', { def: 0.12 }]], 'Takes points 50 % faster, defence +12 % on them.'),
    仁政: P('Benevolence', '仁政', [['aura', 3.5, { reg: 0.7 }], ['heal', 0.08]], 'Friends nearby recover morale; healing +8 %.'),
    征募: P('Recruiter', '征募', [['regen', 0.0012], ['mor0', 3]], 'Fresh men keep arriving.'),
    练兵: P('Drill Troops', '练兵', [['atk', 0.03], ['def', 0.03]], 'Attack and defence +3 %.'),
    寻访: P('Talent Scout', '寻访', [['cdr', 0.07]], 'Abilities return 7 % sooner.'),
    辩才: P('Orator', '辩才', [['shake', 0.35]], 'Morale damage +35 %.'),
    诡计: P('Schemer', '诡计', [['ctl', 0.18]], 'Control lasts 18 % longer.'),
  };

  // ================================================================ ultimates from the 18 kinds of js/specials.js ==
  // every officer already owns a named signature (specials-data.js): its kind picks the shape, its name stays
  const SIG = {
    smite: A('', '', 'strike', 0, 0.8, 2.0, 0, { foe: [['dmg', 0.24, 'p', { low: 0.3 }], ['shake', 14]] }, 'One crushing blow.'),
    cleave: A('', '', 'cone', 0, 0.7, 0, 3.0, { foe: [['dmg', 0.16, 'p'], ['shake', 9]] }, 'A sweep that hits everyone in front.'),
    charge: A('', '', 'dash', 0, 0.6, 6, 6, { foe: [['dmg', 0.15, 'p'], ['push', 1.4], ['shake', 9]] }, 'A charge of 6 tiles.'),
    rampage: A('', '', 'nova', 0, 0.5, 0, 2.6, { foe: [['dmg', 0.145, 'p'], ['expo', 4]], self: [['free', 2], ['def', 0.25, 4]] }, 'Cuts down everything around.'),
    volley: A('', '', 'circle', 0, 0.9, 6.5, 2.0, { foe: [['dmg', 0.155, 'p'], ['shake', 8]] }, 'A deadly volley.'),
    blaze: A('', '', 'circle', 0, 1.0, 6, 2.2, { foe: [['dmg', 0.115, 's'], ['shake', 8]], zone: { k: 'fire', s: 8, c: 0.012 } }, 'A great fire.'),
    storm: A('', '', 'circle', 0, 1.1, 7, 2.8, { foe: [['dmg', 0.12, 's'], ['slow', 0.35, 4], ['shake', 9]] }, 'A storm over a wide area.'),
    flood: A('', '', 'line', 0, 1.0, 7, 7, { W: 1.5, foe: [['dmg', 0.12, 's'], ['push', 1.6], ['slow', 0.4, 3]] }, 'A wall of water in a line.'),
    roar: A('', '', 'nova', 0, 0.7, 0, 3.0, { foe: [['shake', 20], ['stun', 1.4], ['weak', 0.2, 5]] }, 'A roar that breaks hearts.'),
    rally: A('', '', 'team', 0, 0.5, 0, 5, { ally: [['mor', 22], ['clean'], ['atk', 0.18, 7], ['heal', 0.05]] }, 'The whole army takes heart.'),
    command: A('', '', 'team', 0, 0.5, 0, 5, { ally: [['atk', 0.24, 8], ['def', 0.14, 8], ['spd', 0.2, 5]] }, 'One order, one army.'),
    scheme: A('', '', 'circle', 0, 0.8, 6.5, 2.4, { foe: [['conf', 2.2], ['soft', 0.2, 5], ['shake', 10]] }, 'The enemy no longer knows who is who.'),
    drain: A('', '', 'cone', 0, 0.6, 0, 2.6, { foe: [['dmg', 0.15, 'p'], ['drain', 0.6], ['shake', 8]] }, 'Beaten men change sides.'),
    fortify: A('', '', 'team', 0, 0.3, 0, 4, { ally: [['shield', 0.13, 7], ['def', 0.2, 7]] }, 'A wall of shields.'),
    haste: A('', '', 'team', 0, 0.3, 0, 5, { ally: [['spd', 0.35, 7], ['cdr', 6], ['atk', 0.14, 7]] }, 'Everyone acts again, sooner.'),
    heal: A('', '', 'team', 0, 0.4, 0, 4.5, { ally: [['heal', 0.15], ['clean'], ['mor', 10]] }, 'The wounded return to the line.'),
    assassinate: A('', '', 'strike', 0, 0.7, 4.0, 0, { foe: [['dmg', 0.17, 'p'], ['sil', 3], ['soft', 0.2, 4], ['shake', 12]] }, 'Strikes at the officer: no abilities for 3 s.'),
    poison: A('', '', 'circle', 0, 0.8, 6, 2.2, { foe: [['burn', 8, 0.013], ['weak', 0.18, 6], ['shake', 8]] }, 'A slow poison.'),
  };
  const SIG_DEFAULT = { van: 'charge', cha: 'smite', gua: 'fortify', mar: 'volley', rai: 'rampage', str: 'blaze', com: 'command', ste: 'rally' };

  // ================================================================ 32 hand-made kits ==
  // key -> { n, z, f (land), role, arm, st:[war,int,pol] from the game's own data, p passive, a:[3], u ultimate }
  const KITS = {
    // ---- Shu 蜀
    guanyu: { n: 'Guan Yu', z: '关羽', f: 'Shu', role: 'cha', arm: 'cav', st: [98, 78, 62],
      p: P('Beard of Fire', '美髯公', [['nth', 4, [['dmg', 0.014, 'p'], ['shake', 2]]], ['awe', 2.5, 0.03]], 'Every fourth attack also cuts morale; enemies close by fight 3 % worse.'),
      a: [A('Through the Passes', '过关斩将', 'dash', 11, 0.3, 4, 4, { foe: [['dmg', 0.08, 'p'], ['expo', 3]] }, 'Rides 4 tiles into the enemy and exposes the first unit he meets.'),
        A('Drag the Blade', '拖刀计', 'cone', 12, 0.7, 0, 2.4, { foe: [['dmg', 0.085, 'p', { expo: 0.35 }]] }, 'Lures, turns, cuts: 35 % stronger against exposed enemies.'),
        A('For Honour', '义薄云天', 'ally', 16, 0.1, 5, 0, { ally: [['shield', 0.06, 4], ['mor', 6]], self: [['spd', 0.4, 3]] }, 'Shields a friend and hurries to him.')],
      u: A('Green Dragon Crescent Slash', '青龙偃月斩', 'line', 0, 0.9, 5, 5, { W: 1.1, foe: [['dmg', 0.185, 'p', { expo: 0.2 }], ['shake', 12]] }, 'A blade of green light cuts a line of 5 tiles.') },
    zhangfei: { n: 'Zhang Fei', z: '张飞', f: 'Shu', role: 'gua', arm: 'cav', st: [99, 34, 26],
      p: P('Hold the Bridge', '据水断桥', [['lone', { def: 0.14, atk: 0.06 }], ['thorn', 0.10]], 'Stronger when no friend is near; men who attack him in melee get hurt.'),
      a: [A('Serpent Thrust', '蛇矛突刺', 'line', 9, 0.4, 2.8, 2.8, { W: 0.9, foe: [['dmg', 0.09, 'p'], ['pin', 1.0]] }, 'A long thrust that nails enemies to the spot.'),
        A('Come and Die!', '决一死战', 'nova', 14, 0.4, 0, 2.6, { foe: [['taunt', 2.2]], self: [['def', 0.22, 5]] }, 'Everyone nearby must attack him.'),
        A('Drunken Fury', '酒后狂怒', 'self', 15, 0, 0, 0, { self: [['atk', 0.28, 5], ['free', 1]] }, 'Shakes off control and hits harder.')],
      u: A('Roar at Changban', '长坂怒吼', 'nova', 0, 0.8, 0, 3.4, { foe: [['dmg', 0.07, 'p'], ['stun', 1.6], ['shake', 20], ['push', 1.2], ['weak', 0.15, 4]] }, 'One shout stops an army.') },
    zhaoyun: { n: 'Zhao Yun', z: '赵云', f: 'Shu', role: 'van', arm: 'cav', st: [97, 78, 70],
      p: P('All Courage', '一身是胆', [['low', { atk: 0.15, def: 0.18, spd: 0.15 }]], 'Below 40 % troops: faster, harder, tougher.'),
      a: [A('Lone Rider', '单骑冲阵', 'dash', 8, 0.1, 3.6, 3.6, { thru: 1, foe: [['dmg', 0.06, 'p']] }, 'Rides through a unit and out behind it.'),
        A('Hundred Birds', '百鸟朝凤', 'cone', 11, 0.3, 0, 2.2, { foe: [['dmg', 0.085, 'p'], ['slow', 0.25, 2]] }, 'A flurry of spear points.'),
        A('Save the Child', '怀中救主', 'ally', 16, 0, 5, 0, { ally: [['shield', 0.075, 4], ['clean']], self: [['free', 1.5], ['spd', 0.35, 3]] }, 'Frees a friend from control and protects him.')],
      u: A('Seven In, Seven Out', '七进七出', 'dash', 0, 0.5, 6.5, 6.5, { thru: 1, foe: [['dmg', 0.155, 'p'], ['shake', 9]], self: [['free', 3], ['def', 0.25, 4]] }, 'Cuts straight through everything for 6.5 tiles; cannot be stopped.') },
    zhugeliang: { n: 'Zhuge Liang', z: '诸葛亮', f: 'Shu', role: 'str', arm: 'nu', st: [38, 100, 96],
      p: P('Sleeping Dragon', '卧龙', [['cdr', 0.06], ['fire', 0.25]], 'Abilities return 6 % sooner; his fires burn 25 % hotter.'),
      a: [A('Fire at Bowang', '火烧博望', 'circle', 11, 0.8, 6, 1.6, { foe: [['dmg', 0.065, 's']], zone: { k: 'fire', s: 5, c: 0.010 } }, 'Fire on an area; the wind carries it.'),
        A('Stone Sentinel Maze', '八阵图', 'circle', 16, 0.7, 5.5, 2.0, { foe: [['slow', 0.35, 4], ['sil', 1.8]] }, 'Enemies inside lose their way.'),
        A('Empty City', '空城计', 'ally', 17, 0, 5, 0, { ally: [['shield', 0.08, 4], ['clean']], near: [['weak', 0.2, 4]] }, 'A friend is safe while the enemy hesitates.')],
      u: A('Borrow the East Wind', '借东风', 'circle', 0, 1.1, 7.5, 2.6, { wind: 1, foe: [['dmg', 0.10, 's'], ['shake', 8]], zone: { k: 'fire', s: 8, c: 0.011 } }, 'Turns the wind toward the enemy and sets a wide fire.') },
    huangzhong: { n: 'Huang Zhong', z: '黄忠', f: 'Shu', role: 'mar', arm: 'arc', st: [94, 66, 52],
      p: P('Old but Strong', '老当益壮', [['grow', 0.02, 4]], 'Attack grows by 2 % every 10 s of battle, up to 8 %.'),
      a: [A('Willow Leaf Shot', '穿杨箭', 'line', 9, 0.6, 7, 7, { W: 0.8, foe: [['dmg', 0.085, 'p', { low: 0.35 }]] }, 'Long, thin, deadly to the weakened.'),
        A('Covering Volley', '连珠箭', 'circle', 13, 0.6, 5.5, 1.7, { foe: [['dmg', 0.06, 'p'], ['pin', 1.0]] }, 'Pins an area for a moment.'),
        A('Dingjun Charge', '定军山', 'dash', 15, 0.3, 4, 4, { foe: [['dmg', 0.075, 'p'], ['stun', 0.8]] }, 'The archer who comes down the mountain.')],
      u: A('Pierce a Willow at a Hundred Paces', '百步穿杨', 'line', 0, 1.1, 10, 10, { W: 0.8, foe: [['dmg', 0.20, 'p', { low: 0.35 }], ['shake', 10]] }, 'One arrow across half the field.') },
    machao: { n: 'Ma Chao', z: '马超', f: 'Shu', role: 'van', arm: 'cav', st: [98, 44, 30],
      p: P('Ma the Splendid', '锦马超', [['chg', 0.35]], 'Charges hit 35 % harder.'),
      a: [A('Western Gallop', '西凉突骑', 'dash', 10, 0.3, 5, 5, { foe: [['dmg', 0.09, 'p'], ['push', 0.8]] }, 'The longest ordinary charge in the game.'),
        A('Lion Helm', '狮盔兽带', 'self', 14, 0, 0, 0, { self: [['spd', 0.35, 5], ['def', 0.18, 5]] }, 'Faster and tougher for 5 s.'),
        A('Vengeance', '雪恨', 'strike', 10, 0.2, 1.8, 0, { foe: [['dmg', 0.09, 'p', { low: 0.6 }]] }, 'Finishes weakened enemies.')],
      u: A('General of Divine Might', '神威天将军', 'dash', 0, 0.6, 7, 7, { foe: [['dmg', 0.17, 'p'], ['push', 1.5], ['stun', 0.9]] }, 'A charge of 7 tiles that throws the line apart.') },
    liubei: { n: 'Liu Bei', z: '刘备', f: 'Shu', role: 'ste', arm: 'inf', st: [76, 76, 78],
      p: P('Humane Ruler', '仁德', [['aura', 3.5, { def: 0.03, reg: 0.5 }]], 'Friends nearby stand firmer and recover morale.'),
      a: [A('Share the Hardship', '同甘共苦', 'ally', 9, 0.3, 4.5, 0, { ally: [['heal', 0.07], ['def', 0.10, 4]] }, 'Heals and steadies one unit.'),
        A('Twin Swords', '雌雄双剑', 'cone', 10, 0.3, 0, 2.0, { foe: [['dmg', 0.08, 'p'], ['weak', 0.12, 4]] }, 'A quick cut that weakens.'),
        A('Carry the People', '携民渡江', 'team', 17, 0.2, 0, 3.6, { ally: [['spd', 0.22, 5], ['clean'], ['mor', 6]] }, 'Everyone moves, nobody is left behind.')],
      u: A('Peach Garden Oath', '桃园之誓', 'team', 0, 0.5, 0, 6, { ally: [['heal', 0.09], ['mor', 18], ['atk', 0.16, 7]] }, 'Heals, lifts and drives the whole army.') },
    pangtong: { n: 'Pang Tong', z: '庞统', f: 'Shu', role: 'str', arm: 'arc', st: [34, 97, 86],
      p: P('Fledgling Phoenix', '凤雏', [['ctl', 0.18]], 'His control lasts 18 % longer.'),
      a: [A('Chained Ships', '铁索连舟', 'circle', 14, 0.7, 5.5, 1.9, { foe: [['pin', 1.6], ['slow', 0.25, 4]] }, 'Chains a group to the spot: a gift for every fire.'),
        A('Phoenix Fire', '凤火', 'circle', 11, 0.8, 5.5, 1.4, { foe: [['dmg', 0.09, 's', { pin: 0.3 }]] }, '30 % stronger against pinned enemies.'),
        A('Three Plans', '上中下策', 'ally', 14, 0.2, 5, 0, { ally: [['cdr', 5], ['atk', 0.15, 5]] }, 'A friend acts again sooner.')],
      u: A('Chain Stratagem', '连环计', 'circle', 0, 0.9, 6.5, 2.6, { foe: [['conf', 1.8], ['dmg', 0.10, 's'], ['shake', 9]] }, 'The whole group turns on itself.') },
    // ---- Wei 魏
    caocao: { n: 'Cao Cao', z: '曹操', f: 'Wei', role: 'com', arm: 'cav', st: [72, 94, 92],
      p: P('Hero of Chaos', '乱世之奸雄', [['aura', 3.5, { atk: 0.05 }], ['ult', 0.08]], 'Friends nearby hit 5 % harder; his ultimate charges faster.'),
      a: [A('Sword of Heaven', '倚天剑', 'strike', 10, 0.3, 3, 0, { foe: [['dmg', 0.09, 'p'], ['expo', 5]] }, 'Marks one enemy for the whole army.'),
        A('Plum Trees Ahead', '望梅止渴', 'team', 15, 0.2, 0, 4, { ally: [['spd', 0.22, 5], ['atk', 0.12, 5]] }, 'The army finds new strength.'),
        A('Better I Betray', '宁我负人', 'self', 18, 0, 0, 0, { self: [['free', 2], ['shield', 0.08, 5]], near: [['shake', 6]] }, 'He always gets away.')],
      u: A('All Under Heaven Returns', '天下归心', 'team', 0, 0.6, 0, 6, { ally: [['atk', 0.24, 8], ['cdr', 4], ['mor', 10]] }, 'The whole army strikes at once.') },
    xiahoudun: { n: 'Xiahou Dun', z: '夏侯惇', f: 'Wei', role: 'gua', arm: 'inf', st: [90, 60, 62],
      p: P('One Eye', '独目', [['low', { atk: 0.16, def: 0.22 }], ['thorn', 0.06]], 'The worse his wounds, the harder he fights.'),
      a: [A('Unbending', '刚烈', 'strike', 9, 0.3, 1.7, 0, { foe: [['dmg', 0.085, 'p'], ['weak', 0.18, 4]] }, 'Breaks the arm that strikes him.'),
        A('Stand with Me', '同袍', 'team', 13, 0.2, 0, 2.8, { ally: [['shield', 0.05, 5]], self: [['def', 0.15, 5]] }, 'Shields the men beside him.'),
        A('No Step Back', '死战不退', 'nova', 14, 0.4, 0, 2.2, { foe: [['taunt', 2], ['dmg', 0.03, 'p']] }, 'Everyone nearby must fight him.')],
      u: A('Swallow the Eye', '拔矢啖睛', 'nova', 0, 0.7, 0, 2.6, { foe: [['dmg', 0.115, 'p'], ['shake', 12]], self: [['shield', 0.13, 6], ['atk', 0.2, 6]] }, 'Horror for the enemy, a second life for him.') },
    dianwei: { n: 'Dian Wei', z: '典韦', f: 'Wei', role: 'gua', arm: 'inf', st: [96, 36, 20],
      p: P('Bodyguard', '古之恶来', [['guard', 2.6, 0.18]], 'Takes 18 % of the blows meant for friends within 2.6 tiles.'),
      a: [A('Twin Halberds', '双戟', 'cone', 9, 0.4, 0, 2.1, { foe: [['dmg', 0.09, 'p'], ['slow', 0.2, 2]] }, 'Two heavy strokes in front.'),
        A('Throwing Halberds', '飞戟', 'strike', 12, 0.4, 4.2, 0, { foe: [['dmg', 0.055, 'p'], ['stun', 1.0]] }, 'Stops one enemy from a distance.'),
        A('Hold the Gate', '死守辕门', 'self', 15, 0, 0, 0, { self: [['def', 0.35, 4], ['free', 2]] }, 'For 4 s almost nothing moves him.')],
      u: A('Twin Halberds Guard the Lord', '双戟护主', 'team', 0, 0.3, 0, 3.6, { ally: [['shield', 0.12, 6], ['def', 0.12, 6]], self: [['atk', 0.25, 6]], near: [['push', 1.6], ['taunt', 1.5]] }, 'Throws the enemy back and covers every friend nearby.') },
    simayi: { n: 'Sima Yi', z: '司马懿', f: 'Wei', role: 'str', arm: 'nu', st: [62, 99, 94],
      p: P('Patience', '隐忍', [['grow', 0.02, 6, 'sch'], ['def', 0.04]], 'Schemes grow by 2 % every 10 s, up to 12 %.'),
      a: [A('Feigned Illness', '诈病', 'self', 16, 0, 0, 0, { self: [['shield', 0.09, 5], ['cdr', 2]], near: [['weak', 0.15, 4]] }, 'Looks weak, is not.'),
        A('Cold Reading', '洞烛', 'cone', 11, 0.6, 0, 3.4, { foe: [['dmg', 0.08, 's'], ['soft', 0.15, 4]] }, 'Reads and opens every guard in front.'),
        A('Cut the Supply Road', '断粮道', 'circle', 14, 0.7, 6, 1.8, { foe: [['slow', 0.35, 4], ['shake', 8]] }, 'Hunger slows and frightens.')],
      u: A('Eagle\'s Gaze, Wolf\'s Backward Glance', '鹰视狼顾', 'circle', 0, 0.9, 7, 2.6, { foe: [['dmg', 0.125, 's', { low: 0.5 }], ['sil', 2.5], ['shake', 8]] }, 'Waits, sees, ends it: strongest late in a battle.') },
    zhangliao: { n: 'Zhang Liao', z: '张辽', f: 'Wei', role: 'van', arm: 'cav', st: [94, 78, 58],
      p: P('Children Stop Crying', '止啼', [['shake', 0.45], ['first', 0.20]], 'Morale damage +45 %; first blows hit 20 % harder.'),
      a: [A('Night Raid', '夜袭', 'dash', 10, 0.2, 4.4, 4.4, { foe: [['dmg', 0.085, 'p'], ['shake', 5]] }, 'A sudden ride into the line.'),
        A('Call Out My Name', '通名搦战', 'nova', 13, 0.3, 0, 2.3, { foe: [['weak', 0.16, 4], ['shake', 5]] }, 'Enemies nearby lose heart.'),
        A('Back for the Others', '突围救众', 'team', 16, 0.1, 0, 3, { ally: [['spd', 0.3, 4], ['clean']], self: [['def', 0.15, 4]] }, 'Leads a surrounded group out.')],
      u: A('Eight Hundred at Hefei', '威震逍遥津', 'dash', 0, 0.6, 7, 7, { thru: 1, foe: [['dmg', 0.12, 'p'], ['shake', 20], ['weak', 0.18, 5]] }, 'Eight hundred riders, a hundred thousand running.') },
    guojia: { n: 'Guo Jia', z: '郭嘉', f: 'Wei', role: 'str', arm: 'arc', st: [20, 98, 82],
      p: P('Ten Victories', '十胜十败', [['sch', 0.06], ['cdr', 0.05]], 'Schemes +6 %, abilities return 5 % sooner.'),
      a: [A('Read the Enemy', '料敌', 'circle', 10, 0.5, 6, 1.7, { foe: [['dmg', 0.07, 's'], ['expo', 5]] }, 'Exposes a group.'),
        A('Sow Discord', '离间', 'strike', 15, 0.5, 5.5, 0, { foe: [['conf', 2.0], ['soft', 0.12, 5]] }, 'One officer trusts nobody.'),
        A('Light March', '轻兵兼道', 'ally', 13, 0.1, 6, 0, { ally: [['spd', 0.45, 4], ['cdr', 3]] }, 'One friend is suddenly somewhere else.')],
      u: A('Speed Is the Essence of War', '兵贵神速', 'team', 0, 0.3, 0, 6, { ally: [['spd', 0.35, 7], ['cdr', 8], ['atk', 0.20, 8], ['mor', 8]] }, 'Everyone acts again.') },
    xunyu: { n: 'Xun Yu', z: '荀彧', f: 'Wei', role: 'ste', arm: 'inf', st: [20, 96, 98],
      p: P('Supplies Never Stop', '足兵足食', [['heal', 0.10], ['aura', 4, { regen: 0.0007 }]], 'Healing +10 %; friends nearby recover slowly.'),
      a: [A('Fresh Troops', '补员', 'ally', 9, 0.3, 5, 0, { ally: [['heal', 0.07]] }, 'New men for one unit.'),
        A('Fortified Camp', '营垒', 'circle', 18, 0.4, 4.5, 2.1, { friendly: 1, zone: { k: 'fort', s: 8, c: 0.006, def: 0.15 } }, 'A place where friends stand firm and recover.'),
        A('Tiger against Wolf', '驱虎吞狼', 'strike', 15, 0.5, 5.5, 0, { foe: [['conf', 1.8], ['shake', 4]] }, 'One enemy attacks the wrong side.')],
      u: A('Talent Fit for a King', '王佐之才', 'team', 0, 0.4, 0, 6, { ally: [['heal', 0.10], ['clean'], ['ult', 14], ['mor', 10]] }, 'Heals the army and brings every ultimate closer.') },
    // ---- Wu 吴
    sunce: { n: 'Sun Ce', z: '孙策', f: 'Wu', role: 'van', arm: 'cav', st: [96, 72, 70],
      p: P('Little Conqueror', '小霸王', [['kill', [['shield', 0.06, 6], ['atk', 0.12, 8], ['ult', 12]]]], 'Every enemy routed near him makes him stronger.'),
      a: [A('First over the River', '横江', 'dash', 9, 0.2, 4, 4, { foe: [['dmg', 0.085, 'p'], ['slow', 0.2, 2]] }, 'Always the first one there.'),
        A('Hegemon\'s Grip', '霸王之握', 'strike', 13, 0.4, 1.8, 0, { foe: [['dmg', 0.08, 'p'], ['stun', 1.0]] }, 'Grabs the enemy leader and does not let go.'),
        A('Follow Me!', '随我来', 'team', 15, 0.1, 0, 3, { ally: [['spd', 0.25, 4], ['atk', 0.12, 5]] }, 'Friends who keep up hit harder.')],
      u: A('Hegemon\'s Charge', '霸王冲阵', 'dash', 0, 0.6, 6, 6, { foe: [['dmg', 0.18, 'p'], ['push', 1.2]], self: [['atk', 0.2, 6]] }, 'One charge, then he keeps fighting harder.') },
    zhouyu: { n: 'Zhou Yu', z: '周瑜', f: 'Wu', role: 'str', arm: 'arc', st: [78, 97, 86],
      p: P('The Tune Went Wrong', '曲有误', [['fire', 0.35], ['terr', 'river', { sch: 0.10 }]], 'His fires burn 35 % hotter; stronger near water.'),
      a: [A('Fire Ship', '火船', 'line', 11, 0.7, 6, 6, { W: 1.0, foe: [['dmg', 0.055, 's']], zone: { k: 'fire', s: 5, c: 0.0095, line: 1 } }, 'A burning line across the field.'),
        A('Bitter Flesh', '苦肉计', 'ally', 15, 0.3, 5, 0, { ally: [['atk', 0.22, 5], ['spd', 0.15, 5]] }, 'One friend, ready for anything.'),
        A('Song of the Long River', '长河吟', 'circle', 14, 0.6, 5.5, 1.8, { foe: [['shake', 9], ['slow', 0.3, 4]] }, 'Homesick soldiers do not fight.')],
      u: A('Red Cliffs Hellfire', '赤壁业火', 'circle', 0, 1.2, 7, 2.6, { foe: [['dmg', 0.10, 's', { pin: 0.3 }], ['shake', 9]], zone: { k: 'fire', s: 9, c: 0.0115 } }, 'The great fire. Terrible after "Chained Ships".') },
    ganning: { n: 'Gan Ning', z: '甘宁', f: 'Wu', role: 'rai', arm: 'inf', st: [94, 74, 38],
      p: P('Bells and Silk Sails', '锦帆铃声', [['spd', 0.12], ['terr', 'river', { atk: 0.12, spd: 0.7 }], ['cap', 0.4]], 'Fast, at home on water, takes points quickly.'),
      a: [A('Boarding', '跳帮', 'dash', 9, 0.2, 3.6, 3.6, { thru: 1, foe: [['dmg', 0.075, 'p'], ['expo', 3]] }, 'In and out again.'),
        A('Bells in the Dark', '夜铃', 'nova', 13, 0.3, 0, 2.3, { foe: [['shake', 7], ['slow', 0.25, 3]] }, 'You hear the bells, then it is too late.'),
        A('Fearless', '无畏', 'self', 15, 0, 0, 0, { self: [['free', 1.5], ['spd', 0.3, 4], ['atk', 0.18, 4]] }, 'Free, fast, dangerous for 4 s.')],
      u: A('Hundred Riders Raid the Camp', '百骑劫营', 'circle', 0, 0.8, 6, 2.2, { jump: 1, foe: [['dmg', 0.125, 'p'], ['shake', 14]], zone: { k: 'fire', s: 5, c: 0.010 } }, 'Appears in the middle of the enemy and leaves fire behind.') },
    luxun: { n: 'Lu Xun', z: '陆逊', f: 'Wu', role: 'str', arm: 'arc', st: [70, 96, 90],
      p: P('Bear the Shame', '忍辱负重', [['stk', 0.07, 3]], 'Each ability used makes the next scheme 7 % stronger (3 times), until his ultimate.'),
      a: [A('Camp Fires', '火烧连营', 'circle', 11, 0.7, 6, 1.5, { foe: [['dmg', 0.06, 's']], zone: { k: 'fire', s: 6, c: 0.010 } }, 'A fire that wants to spread.'),
        A('Yielding Ground', '以退为进', 'dash', 15, 0, 3, 3, { back: 1, foe: [['slow', 0.4, 3]], self: [['shield', 0.06, 4]] }, 'Steps back and slows the pursuer.'),
        A('White Robes', '白衣渡江', 'ally', 14, 0.2, 5, 0, { ally: [['spd', 0.35, 4], ['atk', 0.18, 4]] }, 'A friend arrives unseen.')],
      u: A('Seven Hundred Li of Fire', '火烧七百里', 'line', 0, 1.0, 9, 9, { W: 1.3, foe: [['dmg', 0.10, 's', { burn: 0.35 }], ['shake', 9]], zone: { k: 'fire', s: 8, c: 0.0105, line: 1 } }, 'A burning line 9 tiles long.') },
    // ---- others in China 群雄
    lubu: { n: 'Lu Bu', z: '吕布', f: 'Dong Zhuo / free', role: 'cha', arm: 'cav', st: [100, 26, 13],
      p: P('Lu Bu among Men', '人中吕布', [['atk', 0.05], ['lone', { atk: 0.08 }]], 'Hits harder, and hardest alone.'),
      a: [A('Sky Piercer', '方天画戟', 'cone', 9, 0.4, 0, 2.3, { foe: [['dmg', 0.095, 'p']] }, 'A wide, heavy stroke.'),
        A('Red Hare', '赤兔', 'dash', 11, 0.2, 5, 5, { foe: [['dmg', 0.065, 'p'], ['push', 0.6]] }, 'Nobody outruns him.'),
        A('One against Three', '战三英', 'self', 16, 0, 0, 0, { self: [['free', 2], ['def', 0.22, 5], ['atk', 0.10, 5]] }, 'The more of you, the better.')],
      u: A('Peerless Under Heaven', '天下无双', 'nova', 0, 0.9, 0, 2.9, { foe: [['dmg', 0.17, 'p'], ['shake', 14], ['expo', 4]] }, 'Everything around him falls.') },
    diaochan: { n: 'Diao Chan', z: '貂蝉', f: 'Dong Zhuo / free', role: 'ste', arm: 'arc', st: [30, 88, 86],
      p: P('The Moon Hides', '闭月', [['awe', 3.2, 0.07], ['ctl', 0.10]], 'Enemies near her fight 7 % worse; her control lasts longer.'),
      a: [A('Turning Sleeves', '回袖', 'cone', 10, 0.4, 0, 3.2, { foe: [['dmg', 0.05, 's'], ['weak', 0.18, 4]] }, 'Beautiful, and nobody hits straight.'),
        A('Song of Parting', '离歌', 'ally', 10, 0.3, 5, 0, { ally: [['heal', 0.055], ['atk', 0.15, 5]] }, 'Heals one friend and gives him courage.'),
        A('Two Promises', '一女二许', 'strike', 15, 0.5, 5, 0, { foe: [['conf', 2.0], ['shake', 5]] }, 'He attacks his own side.')],
      u: A('The Phoenix Pavilion', '凤仪亭', 'circle', 0, 0.8, 6, 2.5, { foe: [['conf', 2.2], ['weak', 0.2, 6], ['shake', 8]], ally: [['mor', 8]] }, 'Two officers, one garden, no army left.') },
    huatuo: { n: 'Hua Tuo', z: '华佗', f: 'free', role: 'ste', arm: 'inf', st: [10, 80, 60],
      p: P('Divine Physician', '神医', [['heal', 0.12], ['rally', 0.12]], 'Healing +12 %; beaten friends return with more men.'),
      a: [A('Scrape the Bone', '刮骨疗毒', 'ally', 8, 0.4, 4.5, 0, { ally: [['heal', 0.085], ['clean']] }, 'Heals one unit and removes all control.'),
        A('Numbing Powder', '麻沸散', 'circle', 15, 0.7, 5, 1.6, { foe: [['stun', 1.2], ['slow', 0.3, 3]] }, 'Puts an area to sleep for a moment.'),
        A('Five Animals', '五禽戏', 'team', 15, 0.2, 0, 3.6, { ally: [['spd', 0.2, 5], ['def', 0.12, 5]] }, 'Loosens tired limbs.')],
      u: A('Return to Life', '妙手回春', 'team', 0, 0.5, 0, 5, { ally: [['heal', 0.17], ['clean'], ['mor', 10]] }, 'The biggest heal in the game.') },
    zhurong: { n: 'Zhurong', z: '祝融', f: 'Nanman', role: 'rai', arm: 'teng', st: [86, 38, 30],
      p: P('Child of the Fire God', '火神之裔', [['fireproof', 0.7], ['terr', 'rough', { atk: 0.10, spd: 0.3 }]], 'Fire hardly touches her; at home in the woods.'),
      a: [A('Flying Knives', '飞刀', 'line', 8, 0.3, 4.6, 4.6, { W: 0.8, foe: [['dmg', 0.075, 'p'], ['burn', 4, 0.006]] }, 'A row of burning blades.'),
        A('Ride the Beast', '驱兽', 'dash', 13, 0.3, 4, 4, { foe: [['dmg', 0.07, 'p'], ['push', 1.0]] }, 'Beasts first, questions later.'),
        A('Snare', '套索', 'strike', 14, 0.4, 4, 0, { foe: [['pin', 1.8], ['pull', 1.5]] }, 'Pulls one enemy out of the line.')],
      u: A('Fire God\'s Flying Knives', '火神飞刀', 'cone', 0, 0.7, 0, 4.2, { foe: [['dmg', 0.13, 'p'], ['burn', 6, 0.010], ['shake', 8]] }, 'A fan of fire 4 tiles deep.') },
    // ---- the wide world 天下
    himiko: { n: 'Himiko', z: '卑弥呼', f: 'Yamatai (Wa)', role: 'str', arm: 'mogong', st: [16, 96, 90],
      p: P('Spirit Way', '鬼道', [['aura', 3.5, { reg: 0.8 }], ['ctl', 0.12]], 'Friends nearby recover morale; control lasts longer.'),
      a: [A('Hundred Mirrors', '铜镜百枚', 'circle', 11, 0.6, 5.5, 1.7, { foe: [['dmg', 0.075, 's'], ['weak', 0.12, 4]] }, 'Blinding light.'),
        A('Seclusion', '深居', 'ally', 15, 0.1, 5, 0, { ally: [['shield', 0.085, 5]] }, 'Nobody may see, nobody may touch.'),
        A('Burnt Bone Oracle', '灼骨占卜', 'team', 16, 0.3, 0, 4, { ally: [['cdr', 3.5], ['mor', 5]] }, 'The army knows what comes.')],
      u: A('Spirit Way Bewilders the Masses', '鬼道惑众', 'circle', 0, 0.9, 6.5, 2.7, { foe: [['conf', 1.8], ['dmg', 0.095, 's'], ['shake', 12]] }, 'The enemy kneels, or runs.') },
    kebineng: { n: 'Kebineng', z: '轲比能', f: 'Xianbei', role: 'rai', arm: 'horsearc', st: [96, 74, 70],
      p: P('Shoot from the Saddle', '且骑且射', [['kite', 0.10], ['spd', 0.06]], 'Shoots while riding; +10 % damage while moving.'),
      a: [A('Feigned Retreat', '佯退', 'dash', 11, 0, 4, 4, { back: 1, foe: [['slow', 0.3, 3], ['expo', 4]], self: [['atk', 0.14, 4]] }, 'Runs away, turns, and you are exposed.'),
        A('Circle of Riders', '环射', 'nova', 11, 0.4, 0, 3.6, { foe: [['dmg', 0.07, 'p']] }, 'Riders circle and shoot.'),
        A('Whistling Arrow', '鸣镝', 'strike', 12, 0.3, 5, 0, { foe: [['dmg', 0.06, 'p'], ['expo', 6]] }, 'Everybody shoots where the arrow whistles.')],
      u: A('A Hundred Thousand Archers', '控弦十万', 'circle', 0, 1.0, 7, 2.7, { foe: [['dmg', 0.14, 'p'], ['slow', 0.35, 4], ['shake', 9]] }, 'The sky goes dark.') },
    ardashir: { n: 'Ardashir I', z: '阿尔达希尔', f: 'Persis / Persia', role: 'com', arm: 'cata', st: [96, 96, 93],
      p: P('King of Kings', '万王之王', [['aura', 3.5, { def: 0.05 }], ['awe', 2.2, 0.05]], 'Friends stand firmer, enemies near him fight worse.'),
      a: [A('Cataphract Wedge', '具装楔阵', 'dash', 12, 0.4, 3.6, 3.6, { foe: [['dmg', 0.08, 'p'], ['push', 1.0]] }, 'Slow to start, impossible to stop.'),
        A('Sacred Flame', '圣火', 'team', 15, 0.3, 0, 3.6, { ally: [['mor', 8], ['atk', 0.14, 6]] }, 'The fire is lit, the army advances.'),
        A('Royal Guard', '近卫', 'self', 16, 0, 0, 0, { self: [['shield', 0.10, 6]] }, 'The guard closes around the king.')],
      u: A('Hormozgan', '霍尔木兹甘', 'dash', 0, 0.7, 5.5, 5.5, { foe: [['dmg', 0.15, 'p'], ['shake', 12]], team: 4, ally: [['atk', 0.16, 7], ['def', 0.10, 7]] }, 'The king charges and the army follows.') },
    severus: { n: 'Septimius Severus', z: '塞维鲁', f: 'Rome', role: 'com', arm: 'legion', st: [84, 90, 86],
      p: P('Enrich the Soldiers', '厚养军士', [['aura', 3.5, { def: 0.03, reg: 0.6 }], ['mor0', 5]], 'Well paid legions do not run.'),
      a: [A('Pila!', '投枪', 'cone', 10, 0.4, 0, 3.2, { foe: [['dmg', 0.075, 'p'], ['soft', 0.12, 4]] }, 'A volley of javelins opens the shields.'),
        A('Testudo', '龟甲阵', 'team', 15, 0.3, 0, 2.8, { ally: [['def', 0.24, 5]], self: [['shield', 0.05, 5]] }, 'A roof of shields.'),
        A('Field Works', '营造', 'circle', 18, 0.5, 4, 2.0, { friendly: 1, zone: { k: 'fort', s: 8, c: 0.003, def: 0.18 } }, 'A small fort in half a second.')],
      u: A('Danube Legions', '多瑙军团', 'team', 0, 0.5, 0, 5, { ally: [['shield', 0.08, 7], ['atk', 0.2, 8], ['mor', 10]] }, 'Whoever has the legions has the world.') },
    karikala: { n: 'Karikala', z: '迦梨迦罗', f: 'Chola', role: 'gua', arm: 'xiang', st: [94, 80, 90],
      p: P('Builder of the Kaveri Dam', '高韦里之堤', [['point', { def: 0.14, atk: 0.08 }], ['cap', 0.4]], 'Stronger on every point he holds.'),
      a: [A('Elephant Push', '象阵推进', 'dash', 11, 0.5, 3, 3, { foe: [['dmg', 0.10, 'p'], ['push', 1.6]] }, 'Moves whole units out of the way.'),
        A('Trumpet', '象鸣', 'nova', 13, 0.4, 0, 2.5, { foe: [['dmg', 0.04, 'p'], ['shake', 7], ['taunt', 1.8]] }, 'Horses panic, men turn to look.'),
        A('Dam', '筑堤', 'team', 16, 0.3, 0, 2.8, { ally: [['shield', 0.055, 6]] }, 'Holds back whatever comes.')],
      u: A('Battle of Venni', '文尼之战', 'cone', 0, 0.8, 0, 3.4, { foe: [['dmg', 0.14, 'p'], ['push', 1.8], ['stun', 1.0]] }, 'Eleven kings, one morning.') },
    fionn: { n: 'Fionn mac Cumhaill', z: '芬恩', f: 'Eriu', role: 'cha', arm: 'mengshi', st: [95, 85, 52],
      p: P('Salmon of Knowledge', '智慧之鲑', [['cdr', 0.08], ['terr', 'rough', { atk: 0.10, spd: 0.3 }]], 'Abilities return 8 % sooner; at home in the woods.'),
      a: [A('Spear of the Hunt', '猎矛', 'strike', 9, 0.4, 4, 0, { foe: [['dmg', 0.085, 'p'], ['expo', 4]] }, 'Thrown from the wood\'s edge.'),
        A('Hounds', '猎犬', 'dash', 12, 0.2, 3.6, 3.6, { foe: [['dmg', 0.06, 'p'], ['pin', 1.0]] }, 'Bran and Sceolang never let go.'),
        A('Fianna!', '菲安纳', 'team', 15, 0.2, 0, 3, { ally: [['atk', 0.14, 5], ['spd', 0.15, 5]] }, 'The band runs with him.')],
      u: A('Spear of the Fianna', '菲安纳之矛', 'line', 0, 0.8, 6, 6, { W: 1.1, foe: [['dmg', 0.185, 'p', { expo: 0.25 }], ['shake', 10]] }, 'One throw along the whole line.') },
    cniva: { n: 'Cniva', z: '克尼瓦', f: 'Goths', role: 'rai', arm: 'mengshi', st: [93, 68, 52],
      p: P('King of the Marsh', '沼泽之王', [['terr', 'rough', { atk: 0.14, def: 0.08, spd: 0.35 }], ['first', 0.25]], 'Woods, hills and first blows belong to him.'),
      a: [A('Out of the Reeds', '苇中伏', 'dash', 9, 0.1, 3.8, 3.8, { foe: [['dmg', 0.085, 'p'], ['slow', 0.3, 2.5]] }, 'You did not see them.'),
        A('False Camp', '空营', 'circle', 14, 0.6, 5, 1.7, { foe: [['pin', 1.4], ['shake', 6]] }, 'The camp is empty. The marsh is not.'),
        A('War Song', '战歌', 'self', 14, 0, 0, 0, { self: [['atk', 0.22, 5], ['spd', 0.2, 5]] }, 'Fast and wild for 5 s.')],
      u: A('Ambush in the Marsh', '沼泽伏兵', 'circle', 0, 0.9, 6, 2.5, { foe: [['dmg', 0.12, 'p'], ['slow', 0.5, 4], ['soft', 0.18, 5]] }, 'Even emperors sink here.') },
    zabba: { n: 'al-Zabba', z: '扎芭', f: 'Arab lands', role: 'ste', arm: 'camel', st: [72, 88, 76],
      p: P('Queen of the Desert', '沙漠女王', [['spd', 0.08], ['ult', 0.10]], 'Quick, and her ultimate charges faster.'),
      a: [A('Caravan of Gifts', '厚礼', 'ally', 9, 0.3, 4.5, 0, { ally: [['heal', 0.055], ['spd', 0.2, 4]] }, 'Fresh men and fresh camels.'),
        A('Poisoned Welcome', '毒酒', 'circle', 13, 0.6, 5, 1.7, { foe: [['burn', 5, 0.009], ['weak', 0.15, 5]] }, 'Drink, dear guest.'),
        A('Sand Veil', '沙幕', 'team', 16, 0.2, 0, 3.4, { ally: [['def', 0.18, 4], ['spd', 0.2, 4]] }, 'The army fades into dust.')],
      u: A('The False Wedding', '诈婚之宴', 'circle', 0, 0.8, 5.5, 2.4, { foe: [['dmg', 0.10, 's'], ['sil', 3], ['shake', 10], ['burn', 5, 0.007]] }, 'Nobody at the table can give an order.') },
    trieu: { n: 'Trieu Thi Trinh', z: '赵氏贞', f: 'Jiaozhi', role: 'van', arm: 'xiang', st: [88, 62, 56],
      p: P('Ride the Storm', '乘风破浪', [['aura', 3, { spd: 0.06, atk: 0.03 }], ['chg', 0.2]], 'Friends nearby are faster; her charge hits harder.'),
      a: [A('White Tusk', '白牙', 'dash', 11, 0.4, 3.6, 3.6, { foe: [['dmg', 0.11, 'p'], ['push', 1.2]] }, 'The one-tusked elephant goes first.'),
        A('Golden Tunic', '金甲', 'self', 14, 0, 0, 0, { self: [['def', 0.25, 5], ['free', 1.5]] }, 'Gold armour, no fear.'),
        A('Drum of the Hills', '九真鼓', 'team', 15, 0.2, 0, 3.4, { ally: [['atk', 0.13, 5], ['mor', 6]] }, 'The hills answer.')],
      u: A('Elephant Breaks the Array', '乘象破阵', 'dash', 0, 0.7, 5.5, 5.5, { foe: [['dmg', 0.155, 'p'], ['push', 1.6], ['stun', 0.9]] }, 'Straight through the middle.') },
  };

  // fine tuning found by "node bench.js --tune": one power number per kit and per role (damage, healing, shields)
  const TUNE = {huangzhong: 0.78, fionn: 0.86, lubu: 0.69, zhaoyun: 0.76, zhurong: 0.86, zhangliao: 0.74, ganning: 0.93, zhouyu: 1.01, severus: 0.93, caocao: 0.84, simayi: 1.02, ardashir: 0.93, zhugeliang: 1.08, xiahoudun: 1.14, himiko: 0.93, machao: 0.88, cniva: 1.22, dianwei: 1.2, pangtong: 1.55, zhangfei: 1.08, trieu: 1.08, karikala: 0.87, guojia: 1.11, guanyu: 0.64, xunyu: 1.06, luxun: 1.34, sunce: 0.87, liubei: 1.09, kebineng: 0.93, diaochan: 1.33, huatuo: 1.28, zabba: 1.22};
  const ROLE_TUNE = {mar: 0.71, cha: 0.65, str: 0.86, ste: 0.63, rai: 0.88, van: 0.64, com: 1.38, gua: 1.61};

  // ================================================================ deputies 副将 ==
  // a second, usually weaker officer inside a unit: a small bonus and one extra order with a long pause
  const DEPUTY = {
    van: A('Deputy: Spur', '副将：策马', 'self', 36, 0, 0, 0, { self: [['spd', 0.35, 4], ['atk', 0.12, 4]] }, 'Faster and a little harder for 4 s.'),
    cha: A('Deputy: Second Blade', '副将：助战', 'strike', 36, 0.2, 1.8, 0, { foe: [['dmg', 0.07, 'p']] }, 'One extra blow.'),
    gua: A('Deputy: Close Ranks', '副将：合盾', 'self', 36, 0, 0, 0, { self: [['shield', 0.06, 5], ['free', 1]] }, 'A shield, and control is shaken off.'),
    mar: A('Deputy: Cover Fire', '副将：掩射', 'circle', 36, 0.5, 5, 1.6, { foe: [['dmg', 0.035, 'p'], ['slow', 0.35, 3]] }, 'Slows an area.'),
    rai: A('Deputy: Scouts', '副将：斥候', 'self', 36, 0, 0, 0, { self: [['spd', 0.5, 4]] }, 'A sprint.'),
    str: A('Deputy: Quick Plan', '副将：急智', 'circle', 36, 0.5, 5, 1.6, { foe: [['weak', 0.18, 5], ['shake', 5]] }, 'Weakens an area.'),
    com: A('Deputy: Relay Orders', '副将：传令', 'team', 36, 0.1, 0, 3.2, { ally: [['atk', 0.10, 5], ['def', 0.06, 5]] }, 'Friends nearby fight better.'),
    ste: A('Deputy: Bandage', '副将：裹伤', 'self', 36, 0.3, 0, 0, { self: [['heal', 0.07], ['clean']] }, 'Heals the own unit.'),
  };

  // ================================================================ levels ==
  // a: level at which abilities 1-3 open, u: the signature becomes a full ultimate (before that: first form, 60 %), rank: levels at which all abilities gain a rank, tal: choices
  const LEVELS = { a: [1, 1, 3], u: 5, rank: [1, 6, 11, 17], tal: [4, 8, 12, 16, 20], max: 20 };
  const TALENTS = [
    { a: ['Swift Hand', '快手', { cd: 0.18, s: 0 }, 'First ability returns 18 % sooner.'], b: ['Heavy Hand', '重手', { pow: 0.16, s: 0 }, 'First ability 16 % stronger.'] },
    { a: ['Wide Reach', '广袤', { size: 0.22, s: 1 }, 'Second ability reaches 22 % further.'], b: ['Long Breath', '绵长', { dur: 0.22, s: 1 }, 'Second ability lasts 22 % longer.'] },
    { a: ['Fierce', '勇烈', { atk: 0.05 }, 'Attack +5 %.'], b: ['Iron', '坚毅', { def: 0.05 }, 'Defence +5 %.'], c: ['Wise', '睿智', { sch: 0.05, heal: 0.05, cdr: 0.03 }, 'Schemes and healing +5 %, abilities return 3 % sooner.'] },
    { a: ['Ready', '蓄势', { ult: 0.18 }, 'Ultimate charges 18 % faster.'], b: ['Grand', '极意', { pow: 0.16, s: 3 }, 'Ultimate 16 % stronger.'] },
    { a: ['Legend of the Field', '沙场传奇', { atk: 0.04, def: 0.04 }, 'Attack and defence +4 %.'], b: ['Legend of the Mind', '韬略传奇', { cdr: 0.08, ult: 0.08 }, 'Abilities and ultimate return 8 % sooner.'] },
  ];
  // what the computer (and "choose for me") takes at each step
  const TAL_AUTO = { van: 'abaab', cha: 'bbaba', gua: 'aabaa', mar: 'baaba', rai: 'abaab', str: 'bacbb', com: 'abbab', ste: 'aacab' };

  // ================================================================ sealed plans 锦囊 ==
  // one an army and battle. n name, z Chinese name, d what it does, c the answer to it
  const PLANS = { open: ['ambush', 'boats', 'drum', 'cut'], atk: ['tunnel', 'traitor', 'drum'], def: ['trap', 'raid', 'oil'] };
  const PLAN_INFO = {
    ambush: { n: 'Hidden Force', z: '伏兵', d: 'An eighth of the men wait in a wood or at the rim of the field and strike from behind.', c: 'The enemy line is thinner than it should be: keep a unit back, stay away from the woods.' },
    boats: { n: 'Burn the Boats', z: '破釜沉舟', d: '28 s: attack +30 %, nobody runs. From then on no beaten unit returns.', c: 'Fall back for half a minute. A blow that hits nobody has cost them everything.' },
    drum: { n: 'The Third Drum', z: '一鼓作气', d: 'All own units are fresh again; enemies in front of them lose breath.', c: 'Strike while their banners hang: a pouch opened in need is a pouch opened too early.' },
    cut: { n: 'Cut the Road', z: '断其归路', d: '25 s: beaten enemies come back later and with fewer men.', c: 'Let nobody rout now: shields, healing, falling back.' },
    tunnel: { n: 'Tunnel', z: '地道', d: 'After 7 s a tunnel opens behind the wall.', c: 'Dust rises where it will open. A unit standing there buries it.' },
    traitor: { n: 'A Friend Inside', z: '内应', d: 'After 7 s somebody opens the gate, and the defenders near it lose heart.', c: 'A lantern swings on the gate. A unit at the gate catches the traitor.' },
    trap: { n: 'Iron Gate', z: '千斤闸', d: 'A gate that was lost falls shut at once, whoever is inside stays inside. It will not hold for long.', c: 'Do not send everyone in; keep the second way open.' },
    raid: { n: 'Night Riders', z: '劫营', d: 'A hidden force outside the city rides against the camp.', c: 'Leave a guard at the camp, or be in the palace first.' },
    oil: { n: 'Burning Oil', z: '火油', d: 'Fire on the busiest way into the city for 11 s.', c: 'Do not crowd together under the wall; attack in two places.' },
  };
  // the temper of an officer (js/voice.js) colours what he does alone: how eagerly he spends abilities, steps aside, rests
  const TEMPER = { bold: { thr: 0.85, dodge: 0.7, rest: 0.4 }, calm: { thr: 1, dodge: 1.1, rest: 1 }, wary: { thr: 1.1, dodge: 1.4, rest: 1.5 }, proud: { thr: 0.95, dodge: 0.6, rest: 0.6 } };
  // legends break one rule of the game. Not part of the comparison of kits at equal stats ("plain")
  const LEGEND = {
    lubu: { n: 'It Takes Three', z: '三英战吕布', k: [['three', { atk: 0.20, def: 0.50 }]], d: 'While fewer than three enemy units are near him, he fights and stands like no other.', c: 'Send three, not one after the other.' },
    zhugeliang: { n: 'Two Pouches', z: '锦囊妙计', k: [], pouch: 1, d: 'His army carries two sealed plans instead of one.', c: 'After the first one, wait for the second.' },
  };
  // scars 伤疤: an up side and a down side
  const SCARS = [
    { k: 'eye', n: 'One Eye', z: '独目', up: 'Morale +8 at the start', down: 'Range -5 %', g: { mor: 8 } }, { k: 'limp', n: 'Old Limp', z: '跛足', up: 'Defence +5 %', down: 'Speed -5 %', g: { def: 0.05 } },
    { k: 'burn', n: 'Burned Hands', z: '灼手', up: 'Fire hurts him a third less', down: 'Attack -3 %', g: { atk: -0.03 } }, { k: 'fear', n: 'Night Terrors', z: '夜惊', up: 'Sees hidden forces one step sooner', down: 'Morale -5 at the start', g: { mor: -5 } },
    { k: 'arrow', n: 'Arrow in the Shoulder', z: '箭创', up: 'Schemes +5 %', down: 'Attack -3 %', g: { sch: 0.05, atk: -0.03 } }, { k: 'pride', n: 'Shaved Beard', z: '割须', up: 'Attack +5 % against the man who did it', down: 'Never refuses his duel', g: {} },
  ];
  // well-known bonds among the hand-made officers; the game adds those of G.bonds
  const BONDS = [['guanyu', 'zhangfei', 'oath'], ['guanyu', 'liubei', 'oath'], ['zhangfei', 'liubei', 'oath'], ['sunce', 'zhouyu', 'oath'], ['zhugeliang', 'pangtong', 'friend'], ['caocao', 'guojia', 'friend'], ['caocao', 'xiahoudun', 'kin'], ['lubu', 'diaochan', 'pair'], ['caocao', 'dianwei', 'friend']];

  return { A, P, ROLES, NEXT, TRAITS, SIG, SIG_DEFAULT, KITS, TUNE, ROLE_TUNE, DEPUTY, LEVELS, TALENTS, TAL_AUTO, PLANS, PLAN_INFO, TEMPER, LEGEND, SCARS, BONDS };
});
