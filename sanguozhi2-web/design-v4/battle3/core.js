'use strict';
/* ==========================================================================
   Battle core, second version (design-v4/battle3) - ONE simulation for both views.
   New against battle2: the drums call one place after another 鼓声所向, breath 气, sealed plans 锦囊, a siege in four lines (suburb, wall,
   streets, palace) with ways that can be shut again and two clocks (OUT_RES, IN_RES), leaving in good order, bonds and joint attacks 合击,
   temper, feats, aftermath, the siege as months on the campaign map (Ring).

   Plain JS, no DOM, no dependencies (only kits.js, which is data). Node and browser (SG.BattleCore).
   The whole battle is one plain-JSON object `S`. `step(S, orders)` advances it by one tick (0.1 s).
   "Turns" and "real time" are not two rule sets: they are two clocks around the same step() (class Session at the end).
   Determinism: seeded random kept inside S; only + - * / and Math.sqrt (no sin, cos, atan2, pow, exp, log, no Date, no
   Math.random) inside step(); damage is collected during a tick and applied at its end, units act in alternating order.

   API
     create(setup) -> S          setup = { kind:'skirmish'|'field'|'siege', seed, armies:[{units:[officer...],ctrl,diff,plans?,bonds?},{...}],
                                           map?, wind?, weather?, city?, works? }
                                 city  = { wall, houses, smithy, market, academy, barracks 1..5, port }   works = { ram, ladders, engine, exit }
                                 officer = { key?, name, war, int, pol, lv, troops, training, arm, role?, traits?, sig?, sigName?,
                                             leader?, gear?, deputy?: role | {role,war,int,pol,name}, tal?, form?, stance?, temper?, pupil? }
     step(S, orders?) -> events  one tick. order = { u, t:'move'|'attack'|'point'|'gate'|'cast'|'hold'|'form'|'stance'|'auto'|'arm'|'duel',
                                             x?, y?, tgt?, pt?, g?, slot?, v?, win?, q?, quick?, fl? } q: put it at the end of the queue; fl: attack from behind
                                 more orders: 'rest' (fall back, catch breath)  'shut' (close a way, g)  'torch' (burn a place, pt)
                                              { side, t:'plan', i, x?, y? } opens a sealed plan   { side, t:'leave' } leaves the field in good order
     aiThink(S, side, diff)      -> orders (pure: does not change S)
     run(S), result(S), xpFor(S), forecast(S, n), feats(S, side), aftermath(S)
     Ring                        the siege on the campaign map, month by month (rules and a simple computer player)
     Session                     the clock: mode 'turn' | 'rt', drafts, automatic stops, switchTo()
     hash(S)                     32-bit hash of the state (proofs, replays, bug reports)
     kitOf(officer)              hand-made kit, or one built from role x arm x traits x signature
     previewShape(S, u, slot, x, y) -> ids that would be hit   (both views draw the marked area with it)
   ========================================================================== */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory(require('./kits.js'));
  else { root.SG = root.SG || {}; root.SG.BattleCore = factory(root.SG.BattleKits); }
})(typeof globalThis !== 'undefined' ? globalThis : this, function (K0) {
  const { ROLES, NEXT, TRAITS, SIG, SIG_DEFAULT, KITS, TUNE, ROLE_TUNE, DEPUTY, LEVELS, TALENTS, TAL_AUTO, PLANS, TEMPER, LEGEND, SCARS } = K0;

  // ================================================================ constants ==
  const SEC = 10;                       // ticks per second
  const C = {
    TURN: 100,                          // one turn 回合 = 10 s of battle time (see bench.js test 3)
    W: 22, H: 16,
    BASE: 0.0095,                       // share of its own effective troops a unit kills per second at equal strength
    K_BEAT: 1.18, K_FEAR: 0.87,         // troop counters: a little stronger than today (1.12 / 0.9), so that they can be seen
    FLANK: 1.16, REAR: 1.40,             // coming from the side or from behind is worth the walk
    MELEE: 1.35,                        // contact distance (tiles)
    CHARGE: 1.35,                       // first hit after a run of 2.6 tiles (mounted troops)
    SCH_SELF: 0.35, SCH_FOE: 0.65,      // what a scheme's percentage refers to: mostly the size of the target ...
    PHY_SELF: 0.65, PHY_FOE: 0.35,      // ... an ability with arms: mostly the own size
    ULT_FIRST: 0.6,                     // below level 5 the signature works in its first form 初式: 60 % power, control 60 % as long
    ULT_WIND: 1.3,                      // ultimates are announced this much longer than the kit table says: time to react
    QUICK: 2.6, QUICK_S: 1.2, QUICK_CD: 14,     // Quick March 急行: every unit can sprint for a moment (about 2.5 tiles on foot, 4 on horseback)
    ULT_POW: 1.7,                       // everything an ultimate does with troops counts this much more
    CAP: 0.16, CAP_ULT: 0.28,           // one ability never takes more than this share of a unit's starting troops
    MOR_LOSS: 1.05,                     // morale lost per 1 % of troops lost
    HEAL_REST: 6, HEAL_AGAIN: 0.55,     // a second healing within 6 s gives only 55 %: healers do not stack
    MOR_HEAL: 0.9,                      // healing also gives morale back
    MOR_NEAR: 5, MOR_NEAR_R: 5,         // friends who see a rout nearby
    WAVER: 25,                          // below this morale a unit wavers: -15 % damage
    RES_LOSS: 34, RES_ROUT: [24, 46], RES_LEAD: 4,   // army resolve lost: by casualties, by the first / the final rout of a unit (x share of the army), extra for the commander
    // breath 气: 0..100, shown as three steps of the unit's banner (high, half, hanging)
    BR_FIGHT: 2.2, BR_SHOOT: 1.4, BR_REST: 12, BR_QUICK: 8, BR_COUNTER: 1.35,       // lost per second in a fight, gained per second out of it, cost of a sprint; troops that are countered tire faster
    BR_HIGH: 66, BR_LOW: 33, BR_FX: [[-0.22, -0.16, -0.08], [0, 0, 0], [0.10, 0.06, 0.03]],      // spent, steady, fresh: attack, defence, speed
    // where the drums call 鼓声所向: from about a third of the battle one place is decisive: whoever holds it takes HOT resolve a second from the enemy and wins back HOT_BACK of it;
    // it is announced HOT_WARN s before and moves on after HOT_S s. HOT_F: weaker in a field battle, HOT_SG: stronger in a siege (before the wall, inside)
    HOT: 0.45, HOT_F: 0.6, HOT_BACK: 1, HOT_MAX: 80, HOT_WARN: 10, HOT_S: 22, HOT_AT: 0.27, HOT_SG: [1.65, 1.65], AHOT: 0.5, GATE_RALLY: 1, GATHER: 0.7, BATTER: 0.2, QUIT: [8, 45], HOT_AT_SG: 0.25,
    BOATS_S: 28, BOATS_ATK: 0.30, BOATS_RES: 24, DRUM_BR: 32, DRUM_MOR: 9, DRUM_ULT: 6, CUT_S: 25, CUT_DELAY: 9, CUT_K: 0.4, HID: 0.12, HID_ATK: 0.25,   // sealed plans
    FEW_ULT: [1, 1.9, 1.55, 1.1], FEW_CD: [1, 0.72, 0.8, 0.95], FEW_PACE: [1, 1.2, 1.12, 1],      // the fewer officers, the more each one acts (index: officers a side)
    RES_POINT: 0.28,                    // resolve drained per second for every point the enemy holds more
    STEADY: 7,                          // seconds of immunity after a hard control
    ULT_BASE: 0.85, ULT_DEAL: 42, ULT_TAKE: 30, ULT_START: 15,
    BEHIND: 10, BEHIND_ULT: 1.45,       // the side that is behind charges ultimates faster
    LAST: 30, LAST_ATK: 0.15,           // last stand 背水: resolve below 30 -> +15 % attack
    DEC_RES: 35, DEC_ULT: 1.6, DEC_DMG: 1.15,        // the decisive hour: starts when a side's resolve falls to 35 or after K.dec seconds
    LV: 0.02,                           // +2 % attack and defence per level
    RANK: 0.07,                         // +7 % ability power per rank
    RALLY_T: 0.45, RALLY_M: 0.85,       // a rallied unit gets back this share of its fallen and this share of its morale
    SURV: [0.50, 0.25],                 // share of the fallen who return after the battle (winner, loser)
    DUO: 55,                            // 合击: a friend nearby whose ultimate is at least this full strikes together with you
    DEP_COVER: 0.6,                     // 文武相济: a deputy who is better in a stat gives 60 % of the difference (a healer beside a warrior)
    DEP: 0.04,                          // a deputy 副将: attack and defence of the unit +4 %, besides one extra order
    // siege: ways into the city, towers, men on the wall
    GATE: 0.32, WALLK: 1, TOWER: 0.7, MAN: 0.22, STONE: 0.003,   // strength of the gate, of a wall section, of the towers; a unit behind a way: -22 % damage to it, and stones on those who attack it
    SHUT: 11, SHUT_HP: 0.40, TRAP_HP: 0.2, BETRAY: 12, OIL: 0.045, RES_WAY: [14, 11], RES_SHUT: [10, 10],          // closing an open way again: progress a second, strength afterwards; resolve: way lost, way shut again (attacker, defender)
    CUT_MOR: 0.9, CUT_BR: 1.2,          // attackers inside while every way is shut: morale and breath lost a second
    BREACH_BR: 35, BARR: 0.03, MILITIA: 0.35, WORK: 1.8, DREAD: 6, ROUT_SG: 0.5, LOSS_SG: 0.7, RES_CAMP: 16,       // the wall falls: defenders inside catch breath, the townsmen 民壮 stand up (share of an average unit at houses level 2)
    OUT_RES: 1.10, OUT_AT: 35,          // resolve the attackers lose a second while every way is shut, from this second on
    EXIT: 1.35,                         // 围师必阙: one gate left free. The city gives up sooner, but its officers escape through it
    IN_RES: 0.65,                       // resolve the city loses a second for every enemy unit in its streets (at most three)
    CITY: 0.025,                        // what a level of barracks (attack) and smithy (defence) above 2 is worth to the defenders
    SIGN: 7,                            // seconds between the sign of a tunnel or a traitor and the moment it opens
  };
  const KIND = {                        // dec: the decisive hour begins, end: time runs out, rally: a routed unit returns after (seconds); pace: scales all damage and healing
    skirmish: { dec: 50, end: 115, rally: 12, pace: 0.45, starts: [7, 14] },
    field: { dec: 120, end: 240, rally: 20, pace: 0.32, starts: [4, 17] },
    siege: { dec: 150, end: 285, rally: 18, pace: 0.28, starts: [3, 14], W: 26 },
  };
  const WX = 12;                        // siege: the column of the city wall; everything right of it is the city
  const T = { Plain: 0, Forest: 1, Hill: 2, Mountain: 3, River: 4, Wall: 5, Gate: 6, Castle: 7, Water: 8, House: 9 };   // same numbers as SG.Terrain / SG.BattleTerrain
  const SPD = [1, 0.72, 0.78, 0, 0.5, 0, 1, 1, 0, 0];      // speed by terrain (0 = cannot enter)
  const COST = [10, 14, 13, 0, 21, 0, 10, 10, 0, 0];
  const TDEF = [1, 1.10, 1.14, 1, 0.85, 1, 1.15, 1.20, 1, 1];

  // ================================================================ troops ==
  // the twelve troop types of js/arms.js (same ids, same counters). r range, s speed (tiles/s), i seconds between attacks; atk / def found by bench.js --tune-arms
  const ARMS = {
    inf: { z: '步兵', b: 'inf', beats: ['cav'], s: 0.62, r: 0, i: 1, atk: 0.95, def: 0.95 },
    cav: { z: '骑兵', b: 'cav', beats: ['arc'], s: 0.95, r: 0, i: 1, atk: 1.07, def: 1.07, charge: 1, rough: 0.8 },
    arc: { z: '弓兵', b: 'arc', beats: ['inf'], s: 0.60, r: 4.4, i: 1.2, atk: 0.98, def: 1.00 },
    nu: { z: '弩兵', b: 'arc', beats: ['cav'], fears: ['inf'], immune: ['cav'], s: 0.55, r: 4.0, i: 1.6, atk: 0.96, def: 0.97 },
    xiang: { z: '象兵', b: 'cav', beats: ['inf', 'cav'], fears: ['arc'], immune: ['inf'], s: 0.55, r: 0, i: 1.4, atk: 0.96, def: 1.03, charge: 1, fire: 1.3, rough: 0.9, siege: 1.5 },
    teng: { z: '藤甲兵', b: 'inf', beats: ['cav'], immune: ['arc'], s: 0.64, r: 0, i: 1, atk: 0.92, def: 0.92, arrow: 0.8, fire: 1.5 },
    legion: { z: '军团', b: 'inf', beats: ['inf'], immune: ['arc'], s: 0.55, r: 0, i: 1, atk: 0.94, def: 0.96 },
    horsearc: { z: '骑射', b: 'cav', beats: ['inf'], immune: ['inf'], s: 0.95, r: 3.3, i: 1.2, atk: 0.96, def: 1.12, rough: 0.8, mobile: 1 },
    cata: { z: '重骑', b: 'cav', beats: ['arc'], immune: ['inf'], s: 0.78, r: 0, i: 1.1, atk: 1.03, def: 1.09, charge: 1, rough: 0.8 },
    camel: { z: '驼骑', b: 'cav', beats: ['arc', 'cav'], s: 0.88, r: 0, i: 1, atk: 1.00, def: 1.02, charge: 1, rough: 0.9 },
    mengshi: { z: '猛士', b: 'inf', beats: ['cav'], s: 0.66, r: 0, i: 1, atk: 1.04, def: 0.85 },
    mogong: { z: '貊弓手', b: 'arc', beats: ['inf'], s: 0.60, r: 4.6, i: 1.2, atk: 0.98, def: 0.94 },
  };
  const strikes = (A, B) => (A.beats.indexOf(B.b) >= 0 || (B.fears && B.fears.indexOf(A.b) >= 0)) && !(B.immune && B.immune.indexOf(A.b) >= 0);
  const armK = {};
  for (const a of Object.keys(ARMS)) { armK[a] = {}; for (const b of Object.keys(ARMS)) { const h = (strikes(ARMS[a], ARMS[b]) ? 1 : 0) - (strikes(ARMS[b], ARMS[a]) ? 1 : 0); armK[a][b] = h > 0 ? C.K_BEAT : h < 0 ? C.K_FEAR : 1; } }

  // the eight formations 阵形 of js/data.js as small trade-offs. area: damage taken from abilities; flank 0: no weak side
  const FORMS = {
    square: { n: 'Square', z: '方圆', a: -0.07, d: 0.11, s: -0.06, flank: 0 },
    snake: { n: 'Long Snake', z: '长蛇', a: 0, d: -0.02, s: 0.18 },
    scale: { n: 'Fish Scale', z: '鱼鳞', a: 0.04, d: 0.02, s: 0 },
    crane: { n: 'Crane Wing', z: '鹤翼', a: 0, d: 0, s: 0, side: 0.10 },                 // +10 % when hitting a side or the rear
    crescent: { n: 'Crescent', z: '偃月', a: 0.09, d: -0.05, s: 0 },
    arrow: { n: 'Arrowhead', z: '锋矢', a: 0.13, d: -0.10, s: 0.05 },
    geese: { n: 'Wild Geese', z: '雁行', a: -0.02, d: -0.02, s: 0.03, area: 0.92 },            // spread out: abilities hurt less
    yoke: { n: 'Yoke', z: '衡轭', a: -0.03, d: 0.08, s: -0.05 },
  };
  const FORM_DEFAULT = { van: 'arrow', cha: 'crescent', gua: 'yoke', mar: 'geese', rai: 'crane', str: 'geese', com: 'scale', ste: 'square' };

  // what a role is worth without any ability: small, but it gives every officer a profile
  const ROLE_MOD = { van: { atk: 0.05, spd: 0.04 }, cha: { atk: 0.02 }, gua: { def: 0.20 }, mar: { atk: -0.04 }, rai: { spd: 0.06 }, str: {}, com: { atk: 0.07, def: 0.11 }, ste: { def: 0.05, rally: 0.15 } };

  // ================================================================ helpers ==
  const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
  function rnd(S) {                       // mulberry32; its state is part of S
    let t = (S.rng = (S.rng + 0x6D2B79F5) | 0);
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  }
  function hash(S) {                      // FNV-1a over the JSON text
    const s = typeof S === 'string' ? S : JSON.stringify(S);
    let h = 2166136261;
    for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); }
    return h >>> 0;
  }
  function nameHash(s) { let h = hash(s); h ^= h >>> 13; h = Math.imul(h, 0x5bd1e995); return ((h ^ (h >>> 15)) >>> 0) / 4294967296; }
  const dist = (a, b) => { const dx = a.x - b.x, dy = a.y - b.y; return Math.sqrt(dx * dx + dy * dy); };
  const cellOf = (S, x, y) => clamp(Math.floor(x + 0.5), 0, S.W - 1) + clamp(Math.floor(y + 0.5), 0, S.H - 1) * S.W;
  const terrAt = (S, x, y) => S.map[cellOf(S, x, y)];

  // ================================================================ a kit for everyone ==
  function roleOf(o) {
    if (o.role && ROLES[o.role]) return o.role;
    if (o.key && KITS[o.key]) return KITS[o.key].role;
    const w = o.war, i = o.int, p = o.pol, b = (ARMS[o.arm] || ARMS.inf).b, tr = o.traits || [];
    const t = id => tr.indexOf(id) >= 0;
    const h = nameHash((o.name || '') + '#role');
    const sc = {
      van: w + (b === 'cav' ? 7 : -3) + (t('神速') || t('突击') ? 7 : 0),
      cha: w + 3 + (t('斗将') || t('勇猛') ? 7 : 0) - (i > w - 8 ? 3 : 0),
      gua: w + (b === 'inf' ? 6 : -4) + (t('铁壁') || t('不屈') || t('筑城') ? 7 : 0),
      mar: w + (b === 'arc' && w >= i ? 12 : -40),
      rai: w - 2 + (o.arm === 'horsearc' ? 14 : b === 'cav' ? 2 : 0) + (t('山战') || t('水战') ? 8 : 0),
      str: i + 4 + (t('鬼谋') || t('火攻') || t('诡计') ? 6 : 0) - (w > i ? 6 : 0),
      com: (w + i) / 2 + 10 + (t('统率') || t('威名') ? 9 : 0) - Math.abs(w - i) * 0.25,
      ste: p + 3 + (t('仁政') || t('屯田') || t('商才') || t('辩才') ? 6 : 0) - (w > p + 8 ? 8 : 0),
    };
    let best = 'gua', bv = -1e9, k = 0;
    for (const id of Object.keys(sc)) { const v = sc[id] + ((h * 8 + k * 0.37) % 1) * 5; k++; if (v > bv) { bv = v; best = id; } }
    return best;
  }
  function kitOf(o) {
    if (o.key && KITS[o.key]) return KITS[o.key];
    const role = roleOf(o), R = ROLES[role], h = nameHash((o.name || '') + '#kit');
    const tr = (o.traits || []).filter(t => TRAITS[t]), pas = tr.length ? tr.map(t => TRAITS[t]) : [TRAITS.练兵];
    // the role gives the first two abilities; the third is the role's own or a neighbour's (decided by the name, always the same)
    const third = h < 0.5 ? R.a[2] : ROLES[NEXT[role]].a[h < 0.75 ? 0 : 1];
    const sig = SIG[o.sig] || SIG[SIG_DEFAULT[role]];
    return { n: o.name || R.n, z: o.name || R.z, role, arm: o.arm || 'inf', gen: 1,
      p: { n: pas.map(x => x.n).join(' + '), z: pas.map(x => x.z).join('·'), k: [].concat.apply([], pas.map(x => x.k)), d: pas.map(x => x.d).join(' ') },
      a: [R.a[0], R.a[1], third], u: Object.assign({}, sig, { n: o.sigName || R.n + ' ultimate', z: o.sigName || '' }) };
  }
  // kits are rules, not state: the state only keeps what is needed to find them again (u.kd)
  const kitCache = new Map();
  function kitFor(u) {
    const id = u.kd.key || u.kd.id; let k = kitCache.get(id);
    if (!k) { if (kitCache.size > 4000) kitCache.clear(); k = kitOf(u.kd); kitCache.set(id, k); }
    return k;
  }
  function abil(u, slot) { return slot === 3 ? kitFor(u).u : slot === 4 ? (u.dep ? DEPUTY[u.dep] : null) : kitFor(u).a[slot]; }
  const rankAt = lv => { let r = 0; for (const x of LEVELS.rank) if (lv >= x) r++; return r; };        // 1..4
  function autoTal(role, lv) { let n = 0; for (const x of LEVELS.tal) if (lv >= x) n++; return TAL_AUTO[role].slice(0, n); }
  function talSum(u, key, slot) {
    let v = 0;
    for (let i = 0; i < u.tal.length; i++) { const t = TALENTS[i][u.tal[i]]; if (!t) continue; const e = t[2]; if (e[key] && (e.s === undefined || e.s === slot)) v += e[key]; }
    return v;
  }
  const passive = u => (u.kd.leg ? legK(u) : kitFor(u).p.k), legCache = {}, legK = u => legCache[u.kd.key] || (legCache[u.kd.key] = kitFor(u).p.k.concat(LEGEND[u.kd.key].k));
  const tuneOf = u => (u.kd.key ? TUNE[u.kd.key] || 1 : ROLE_TUNE[u.role] || 1);
  const powerOf = (u, slot) => (1 + C.RANK * (u.rk - 1)) * (1 + talSum(u, 'pow', slot)) * tuneOf(u) * (slot === 3 ? C.ULT_POW * (u.lv < LEVELS.u ? C.ULT_FIRST : 1) * (u.duo ? 1.2 : 1) : 1);

  // ================================================================ map (only for tests: the game passes SG.BattleTerrain's map) ==
  function genMap(kind, seed) {
    const S = { rng: seed | 0 }, W = KIND[kind].W || C.W, H = C.H, m = new Array(W * H).fill(T.Plain);
    const blob = (t, n, r0, xa, xb) => {
      for (let k = 0; k < n; k++) {
        const cx = xa + rnd(S) * (xb - xa), cy = rnd(S) * H, r = r0 * (0.6 + rnd(S) * 0.8);
        for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) { const dx = x - cx, dy = y - cy; if (dx * dx + dy * dy < r * r) m[y * W + x] = t; }
      }
    };
    if (kind === 'siege') return cityMap(S, m, W, H, blob);
    blob(T.Forest, 5, 1.7, 3, W - 4); blob(T.Hill, 3, 1.7, 5, W - 6); blob(T.Mountain, 2, 1.2, 6, W - 7);
    if (rnd(S) < 0.65) {                // a river with three bridges
      let rx = 8 + Math.floor(rnd(S) * 3);
      const br = [3 + Math.floor(rnd(S) * 2), 8, 12 + Math.floor(rnd(S) * 2)];
      for (let y = 0; y < H; y++) { m[y * W + rx] = br.indexOf(y) >= 0 ? T.Plain : T.River; if (rnd(S) < 0.3) { rx = clamp(rx + (rnd(S) < 0.5 ? -1 : 1), 8, 10); if (br.indexOf(y) < 0) m[y * W + rx] = T.River; } }
    }
    // open field: turned by 180 degrees, so that neither side has the better ground (real maps are not)
    for (let y = 0; y < H; y++) for (let x = W / 2; x < W; x++) m[y * W + x] = m[(H - 1 - y) * W + (W - 1 - x)];
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) if (SPD[m[y * W + x]] === 0 && (x < 5 || x > W - 6)) m[y * W + x] = T.Plain;
    return m;
  }
  // a city and the land in front of it, 26 x 16. The same places as the 3D city (js/city3d.js): before the wall the smithy, the market, fields, barracks;
  // in the wall one gate; behind it streets between blocks of houses, the drum tower, and the palace on its hill at the far end
  function cityMap(S, m, W, H, blob) {
    const cy = H >> 1, put = (t, x0, x1, y0, y1) => { for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) if (x >= 0 && y >= 0 && x < W && y < H) m[y * W + x] = t; };
    blob(T.Forest, 4, 1.5, 3, 9); blob(T.Hill, 2, 1.2, 4, 8);
    if (rnd(S) < 0.35) { const br = [3, 8, 13]; for (let y = 0; y < H; y++) m[y * W + 6] = br.indexOf(y) >= 0 ? T.Plain : T.River; }
    put(T.Plain, 0, 4, cy - 2, cy + 2); put(T.Plain, WX - 2, W - 1, 0, H - 1); put(T.Plain, 7, 9, 3, 5); put(T.Plain, 7, 9, 11, 13);
    put(T.Wall, WX, WX, 0, H - 1); m[cy * W + WX] = T.Gate; m[3 * W + WX] = T.Gate; m[13 * W + WX] = T.Gate;
    put(T.House, WX + 1, W - 1, 0, 0); put(T.House, WX + 1, W - 1, H - 1, H - 1);
    put(T.House, 15, 16, 4, 5); put(T.House, 15, 16, 11, 12); put(T.House, 19, 20, 3, 5); put(T.House, 19, 20, 11, 13);
    put(T.House, 21, W - 1, 0, 4); put(T.House, 21, W - 1, 12, H - 1); put(T.Hill, 21, W - 1, 5, 11); m[cy * W + 23] = T.Castle;
    return m;
  }
  function freeNear(m, W, H, x, y, ok) {
    for (let r = 0; r < 6; r++) for (let dy = -r; dy <= r; dy++) for (let dx = -r; dx <= r; dx++) {
      if (Math.max(Math.abs(dx), Math.abs(dy)) !== r) continue;
      const a = x + dx, b = y + dy; if (a < 0 || b < 0 || a >= W || b >= H) continue;
      const t = m[b * W + a]; if (SPD[t] > 0 && t !== T.Gate && (!ok || ok(a, b))) return { x: a, y: b };
    }
    return { x, y };
  }

  // ================================================================ create ==
  function create(setup) {
    const kind = KIND[setup.kind] ? setup.kind : 'field', K = KIND[kind], W = K.W || C.W, H = C.H, cy = H >> 1;
    const map = setup.map ? setup.map.slice() : genMap(kind, (setup.mapSeed !== undefined ? setup.mapSeed : setup.seed) * 7919 + 13);
    const S = {
      v: 2, kind, seed: setup.seed | 0, rng: (setup.seed | 0) ^ 0x5bd1e995, tick: 0, W, H, map, mid: 0, few: 3, ph: 0, first: 0, hot: -1, hotNext: -1, hotAt: 0,
      wind: setup.wind || null, wet: setup.weather === 'rain' ? 1 : 0, side: [], units: [], zones: [], points: [], gates: [], signs: [], over: null, dec: 0, zid: 1,
    };
    if (!S.wind) { const q = Math.floor(rnd(S) * 8), h = 0.7071; const d = [[1, 0], [-1, 0], [0, 1], [0, -1], [h, h], [-h, h], [h, -h], [-h, -h]][q]; S.wind = { x: d[0], y: d[1] }; }
    const siege = kind === 'siege', city = siege ? Object.assign({ wall: 2, houses: 2, smithy: 2, market: 2, academy: 2, barracks: 2, port: 0 }, setup.city) : null, works = siege ? Object.assign({ ram: 0, ladders: 0, engine: 0 }, setup.works) : null;
    if (siege) { S.city = city; S.works = works; }
    S.few = Math.min(3, Math.max(setup.armies[0].units.length, setup.armies[1].units.length));
    const hidden = [];
    for (let s = 0; s < 2; s++) {
      const army = setup.armies[s], list = army.units.slice(0, 5), lead = Math.max(0, list.findIndex(o => o.leader)), base = S.units.length, pool = PLANS[siege ? (s ? 'def' : 'atk') : 'open'];
      // sealed plans 锦囊: one an army, drawn from three fitting ones; a legend of schemes brings a second one
      let plans = army.plans ? army.plans.slice() : null;
      if (!plans) { plans = [pool[(rnd(S) * pool.length) | 0]]; const more = list.some(o => legendOf(o) && legendOf(o).pouch) || (city && s === 1 && city.academy >= 4); if (more) { const rest = pool.filter(k => k !== plans[0]); plans.push(rest[(rnd(S) * rest.length) | 0]); } }
      S.side.push({ res: army.res ? clamp(army.res, 30, 100) : 100, max: army.res ? clamp(army.res, 30, 100) : 100, ctrl: army.ctrl || 'ai', diff: army.diff || 'normal', T0: 0, n: list.length, held: 0, drum: 0, duel: 0, left: 0, low: 0, plans: plans.map(k => ({ k, at: 0 })), boats: 0, cut: 0, bonds: (army.bonds || []).map(b => [base + b[0], base + b[1], b[2] || 'friend']), pt: 0, burnt: 0 });
      const give = plans.some(k => k === 'ambush' || k === 'raid') ? 1 - C.HID : 1;                  // the hidden men come out of the own ranks: nothing is free
      const out = siege && s === 1 && army.post !== 'wall' ? list.map((o, i) => i).filter(i => i !== lead && !(ARMS[o_arm(list[i])].r > 0) && !SOFTR[roleOf(list[i])]).slice(0, 2) : [];      // who starts in the suburb
      let k = 0, seat = 0;
      list.forEach((o, i) => {
        const kit = kitOf(o), AR = ARMS[o_arm(o)], back = AR.r > 0 || kit.role === 'str' || kit.role === 'ste' ? 1.6 : 0, spread = [0, -2.6, 2.6, -5.2, 5.2][i];
        let at = o.at, home = null;
        if (siege && s === 1) { home = [21, cy + [0, -2, 2, -3, 3][i]]; if (!at) at = i === lead ? [20, cy] : out.indexOf(i) >= 0 ? [[9, 5], [9, 11]][k++] : [[14, 6], [14, 10], [14, 8], [18, 8]][seat++]; }
        if (!at) at = [s === 0 ? K.starts[0] - back : K.starts[1] + back, s === 0 ? cy + spread : H - 1 - cy - spread];
        const u = addUnit(S, s, o, at, i === lead ? 1 : 0, o.troops * give); if (home) { u.sx = home[0]; u.sy = home[1]; if (!o.stance) u.stance = 'hold'; }
        S.side[s].T0 += o.troops;
      });
      if (give < 1) hidden.push([s, S.side[s].T0 * C.HID, list, 'ambush']);
      if (siege && s === 1) hidden.push([1, S.side[1].T0 / list.length * C.MILITIA * (0.2 + 0.4 * city.houses), list, 'militia']);
    }
    // frontage 正面: only the front ranks fight, so twice the men endure twice as long but hit only 1.4 times as hard
    const ref = (S.side[0].T0 + S.side[1].T0) / S.units.length;
    // men who are not on the field yet: the hidden force of a sealed plan, the townsmen of a city. They have no abilities and no general of name
    for (const [s, n, list, k] of hidden) {
      const w = list.reduce((a, o) => a + o.war, 0) / list.length, u = addUnit(S, s, { name: k === 'militia' ? 'Townsmen' : 'Hidden force', war: k === 'militia' ? 52 : Math.max(66, w), int: 45, pol: 45, lv: list[0].lv, training: k === 'militia' ? 45 : 70, arm: 'inf', role: 'gua', troops: n }, [siege && s ? 21 : s ? W - 2 : 1, cy], 0, n);
      u.on = 0; u.wait = k; u.lv = Math.min(u.lv, 2); u.auto = 2;
    }
    for (const u of S.units) u.f0 = Math.sqrt(u.T0 * ref);
    // objectives
    if (siege) {
      S.points.push({ k: 'keep', x: 23, y: cy, r: 1.6, own: 1, pr: 0 }, { k: 'camp', x: 2, y: cy, r: 1.4, own: 0, pr: 0 }, { k: 'smithy', x: 8, y: 4, r: 1.4, own: 1, pr: 0 }, { k: 'market', x: 8, y: 12, r: 1.4, own: 1, pr: 0 }, { k: 'drum', x: 17, y: 2, r: 1.4, own: 1, pr: 0 }, { k: 'granary', x: 17, y: 13, r: 1.4, own: 1, pr: 0 });
      const hp = Math.round((S.side[0].T0 + S.side[1].T0) / 2 * (0.07 + 0.04 * city.wall) * C.GATE), way = (k, y, f) => S.gates.push({ k, x: WX, y, hp: Math.round(hp * f), hp0: Math.round(hp * f), shut: 0, lost: 0 });
      way('gate', cy, works.engine ? 0.85 : 1); way('wall', 3, C.WALLK * (works.engine ? 0.8 : 1)); way('wall', 13, C.WALLK * (works.engine ? 0.8 : 1));
      if (S.side[0].plans.some(p => p.k === 'tunnel')) { const y = rnd(S) < 0.5 ? 5 : 11; map[y * W + WX] = T.Gate; way('tunnel', y, 1); }      // its mouth is only shown when the plan is opened
    } else {
      const add = (k, x, y) => { const p = freeNear(map, W, H, x, y); map[p.y * W + p.x] = k === 'hill' ? T.Hill : T.Plain; S.points.push({ k, x: p.x, y: p.y, r: 1.5, own: -1, pr: 0 }); };
      if (kind === 'skirmish') { add('hill', 10, 5); add('depot', 11, 10); }
      else { add('drum', 10, 3); add('hill', 10 + (setup.seed & 1), 8); add('depot', 11, 12); }
    }
    if (siege) S.side[1].res -= C.DREAD * ((works.ram ? 1 : 0) + (works.ladders ? 1 : 0) + (works.engine ? 1.4 : 0));      // for a month the city watched it grow; engines throw stones for days
    S.mid = hash(map.join(','));
    return S;
  }
  const o_arm = o => (ARMS[o.arm] ? o.arm : kitOf(o).arm), SOFTR = { str: 1, ste: 1, mar: 1 };
  const legendOf = o => (o.key && !o.plain ? LEGEND[o.key] : null);
  function addUnit(S, s, o, at, lead, troops) {
    const kit = kitOf(o), arm = o_arm(o), AR = ARMS[arm], g = o.gear || {}, tr = o.training === undefined ? 70 : o.training;
    const lv = clamp(o.lv || 1, 1, LEVELS.max), lk = 1 + C.LV * (lv - 1), tk = 0.90 + tr / 700, p = freeNear(S.map, S.W, S.H, clamp(Math.round(at[0]), 0, S.W - 1), clamp(Math.round(at[1]), 0, S.H - 1));
    const T0 = Math.max(60, Math.round(troops)), dep = o.deputy && o.deputy.role ? o.deputy : null, dr = dep ? dep.role : o.deputy, syn = (o.syn || 0) + (DEPUTY[dr] ? C.DEP : 0);
    // 文武相济: a deputy covers what the leader lacks: the unit fights with the leader's value plus 60 % of what the deputy has more
    const both = (a, b) => (b > a ? a + C.DEP_COVER * (b - a) : a), war = dep ? both(o.war, dep.war || 0) : o.war, int = dep ? both(o.int, dep.int || 0) : o.int, pol = dep ? both(o.pol, dep.pol || 0) : o.pol;
    const kd = { key: KITS[o.key] ? o.key : '', id: '', name: o.name || kit.n, war: o.war, int: o.int, pol: o.pol, arm, role: o.role || '', sig: o.sig || '', sigName: o.sigName || '', traits: o.traits || [], leg: legendOf(o) ? 1 : 0 };
    if (!kd.key) kd.id = 'g:' + JSON.stringify(kd);
    const u = {
      id: S.units.length, side: s, name: kd.name, kd, role: kit.role, arm, lv, rk: rankAt(lv), war, int, pol, lead, dep: DEPUTY[dr] ? dr : '', tem: TEMPER[o.temper] ? o.temper : '', hand: o.hand || '', pup: o.pupil ? 1 : 0,
      ap: (50 + war) * lk * tk * (AR.atk || 1) * (1 + (g.atk || 0) + syn), dp: (55 + 0.65 * war + 0.3 * int) * lk * tk * (AR.def || 1) * (1 + (g.def || 0) + syn),
      sp: (50 + int) * lk * (1 + (g.sch || 0)), sr: (72 + 0.45 * int + 0.2 * pol) * lk, hp: (50 + 0.65 * pol + 0.35 * int) / 125 * lk, crit: clamp(0.04 + (g.crit || 0), 0, 0.2),
      T0, T: T0, f0: 0, sh: 0, shT: 0, mor: 0, mor0: 0, br: 100, busy: -99, x: p.x, y: p.y, fx: s === 0 ? 1 : -1, fy: 0, run: 0, on: 1, wait: '',
      ord: { t: 'hold' }, q: [], tg: -1, ltg: -1, atkAt: 0, nAtk: 0, cast: null, dash: null, cd: [0, 0, 0, 0, 0, 0], ult: C.ULT_START, armed: -1, duo: 0, stk: 0,
      st: { stun: 0, conf: 0, pin: 0, sil: 0, expo: 0, steady: 0, free: 0, taunt: 0 }, tby: -1, md: [], bn: [],
      tal: o.tal || autoTal(kit.role, lv), auto: o.auto || 0, stance: o.stance || 'free', form: FORMS[o.form] ? o.form : FORM_DEFAULT[kit.role], formAt: 0,
      lastBy: -1, healAt: -99, dealt: 0, taken: 0, healed: 0, routs: 0, caps: 0, ctl: 0, sur: 0, falls: 0, back: 0, sx: p.x, sy: p.y,
    };
    let m0 = 58 + tr / 5 + (g.mor || 0); for (const e of kit.p.k) if (e[0] === 'mor0') m0 += e[1];
    u.mor = u.mor0 = Math.min(100, m0); S.units.push(u); return u;
  }

  // ================================================================ ways ==
  // Dijkstra field from a goal cell, cached outside the state (it only depends on the map, the open gates and the side)
  const fields = new Map();
  function gateShut(S, x, y, side) { for (const g of S.gates) if (g.x === x && g.y === y) return g.hp > 0 && !(side === 1 && g.k === 'gate'); return false; }      // the defenders have the key of the gate
  function blocked(S, side, x, y) {
    if (x < 0 || y < 0 || x >= S.W || y >= S.H) return true;
    const t = S.map[y * S.W + x];
    return SPD[t] === 0 || (t === T.Gate && gateShut(S, x, y, side));
  }
  const NX = [1, -1, 0, 0, 1, 1, -1, -1], NY = [0, 0, 1, -1, 1, -1, 1, -1];
  function field(S, side, goal, rough) {
    let gm = 0; for (let i = 0; i < S.gates.length; i++) if (S.gates[i].hp > 0) gm |= 1 << i;
    const key = S.mid + '|' + (gm ? gm * 2 + side : 0) + '|' + goal + '|' + rough;
    const c0 = fields.get(key); if (c0) return c0;
    if (fields.size > 800) fields.clear();
    const W = S.W, H = S.H, d = new Int32Array(W * H).fill(1e9), buckets = [[goal]]; d[goal] = 0;
    for (let c = 0; c < buckets.length; c++) {
      const b = buckets[c]; if (!b) continue;
      for (let i = 0; i < b.length; i++) {
        const n = b[i]; if (d[n] !== c) continue;
        const x = n % W, y = (n / W) | 0;
        for (let k = 0; k < 8; k++) {
          const a = x + NX[k], e = y + NY[k]; if (blocked(S, side, a, e)) continue;
          if (k > 3 && (blocked(S, side, a, y) || blocked(S, side, x, e))) continue;
          const m = e * W + a, t = S.map[m], base = rough && (t === T.Forest || t === T.Hill || t === T.River) ? 11 : COST[t];
          const nc = c + (k > 3 ? ((base * 14) / 10) | 0 : base);
          if (nc < d[m]) { d[m] = nc; (buckets[nc] || (buckets[nc] = [])).push(m); }
        }
      }
    }
    fields.set(key, d); return d;
  }
  function clear(S, side, x0, y0, x1, y1) {
    const dx = x1 - x0, dy = y1 - y0, n = Math.ceil(Math.sqrt(dx * dx + dy * dy) / 0.45);
    for (let i = 1; i <= n; i++) if (blocked(S, side, Math.floor(x0 + dx * i / n + 0.5), Math.floor(y0 + dy * i / n + 0.5))) return false;
    return true;
  }
  // one step toward a point; returns the distance that is left
  function walk(S, u, tx, ty, stop, v) {
    const dx0 = tx - u.x, dy0 = ty - u.y, L0 = Math.sqrt(dx0 * dx0 + dy0 * dy0);
    if (L0 <= stop) return L0;
    let gx = tx, gy = ty, last = true;
    if (!clear(S, u.side, u.x, u.y, tx, ty)) {
      const f = field(S, u.side, cellOf(S, tx, ty), v.rough ? 1 : 0), W = S.W, c = cellOf(S, u.x, u.y), cx = c % W, cy = (c / W) | 0;
      let best = -1, bv = f[c];
      for (let k = 0; k < 8; k++) {
        const a = cx + NX[k], b = cy + NY[k]; if (blocked(S, u.side, a, b) || (k > 3 && (blocked(S, u.side, a, cy) || blocked(S, u.side, cx, b)))) continue;
        const m = b * W + a; if (f[m] < bv) { bv = f[m]; best = m; }
      }
      if (best < 0) return L0;                      // no way (a shut gate)
      gx = best % W; gy = (best / W) | 0; last = false;
    }
    const dx = gx - u.x, dy = gy - u.y, L = Math.sqrt(dx * dx + dy * dy) || 1, sp = Math.min(v.spd / SEC, last ? L0 - stop : L);
    u.x += dx / L * sp; u.y += dy / L * sp; if (!mod(u, 'quick')) { u.fx = dx / L; u.fy = dy / L; } u.run += sp;                    // in Quick March the shields stay toward the enemy
    return L0 - sp;
  }
  function shove(S, t, dx, dy) {
    const n = Math.ceil(Math.sqrt(dx * dx + dy * dy) / 0.3);
    for (let i = 0; i < n; i++) { const x = clamp(t.x + dx / n, 0, S.W - 1), y = clamp(t.y + dy / n, 0, S.H - 1); if (blocked(S, t.side, Math.floor(x + 0.5), Math.floor(y + 0.5))) break; t.x = x; t.y = y; }
  }

  // ================================================================ modifiers of one tick ==
  function mod(u, k) { let hi = 0, lo = 0; for (const m of u.md) if (m[0] === k) { if (m[1] > hi) hi = m[1]; else if (m[1] < lo) lo = m[1]; } return hi + lo; }   // the best of a kind counts, never the sum
  function addMod(t, k, v, until) { for (const m of t.md) if (m[0] === k && m[1] === v) { if (until > m[2]) m[2] = until; return; } t.md.push([k, v, until]); }
  const breath = u => (u.br >= C.BR_HIGH ? 2 : u.br >= C.BR_LOW ? 1 : 0);      // 盛 fresh, 衰 steady, 竭 spent
  function views(S) {
    const U = S.units, n = U.length, out = new Array(n), dec = S.dec > 0;
    for (let i = 0; i < n; i++) {
      const u = U[i], v = out[i] = { atk: 1, def: 1, spd: 1, sch: 1, heal: 1, ctl: 1, shake: 1, fire: 1, ult: 1, cdr: 0, reg: 0, regen: 0, chg: 0, rough: 0, dec };
      if (!u.on) continue;
      const AR = ARMS[u.arm], F = FORMS[u.form], t = terrAt(S, u.x, u.y), low = u.T < u.T0 * 0.4, rough = t === T.Forest || t === T.Hill, forming = u.formAt > S.tick;
      let wetFeet = t === T.River;
      for (let k = 0; k < 4 && !wetFeet; k++) { const a = Math.floor(u.x + 0.5) + NX[k], b = Math.floor(u.y + 0.5) + NY[k]; if (a >= 0 && b >= 0 && a < S.W && b < S.H && S.map[b * S.W + a] === T.River) wetFeet = true; }
      let atk = 1 + mod(u, 'atk') + mod(u, 'weak') + talSum(u, 'atk') + (forming ? -0.1 : F.a), def = 1 + mod(u, 'def') + mod(u, 'soft') + talSum(u, 'def') + (forming ? -0.1 : F.d);
      let spd = 1 + mod(u, 'quick') + mod(u, 'spd') + mod(u, 'slow') + F.s, sch = 1 + talSum(u, 'sch'), ts = 0;
      { const m = ROLE_MOD[u.role]; atk += m.atk || 0; def += m.def || 0; spd += m.spd || 0; }
      { const b = C.BR_FX[breath(u)]; atk += b[0]; def += b[1]; spd += b[2]; }
      if (S.side[u.side].boats > S.tick) atk += C.BOATS_ATK;
      if (S.city && u.side === 1) { atk += C.CITY * (S.city.barracks - 2); if (S.points[2].own === 1) def += C.CITY * (S.city.smithy - 2); }      // drilled in their own barracks, armoured by their own smithy (as long as they hold it)
      v.heal += talSum(u, 'heal'); v.cdr += talSum(u, 'cdr'); v.ult += talSum(u, 'ult');
      for (const e of passive(u)) {
        const c = e[1];
        switch (e[0]) {
          case 'atk': atk += c; break; case 'def': def += c; break; case 'spd': spd += c; break; case 'sch': sch += c; break;
          case 'heal': v.heal += c; break; case 'ctl': v.ctl += c; break; case 'shake': v.shake += c; break; case 'fire': v.fire += c; break;
          case 'ult': v.ult += c; break; case 'cdr': v.cdr += c; break; case 'regen': v.regen += c; break; case 'chg': v.chg += c; break;
          case 'low': if (low) { atk += c.atk || 0; def += c.def || 0; spd += c.spd || 0; } break;
          case 'terr': { const b = e[2]; if (b.spd && c === 'rough') v.rough = 1; if (c === 'river' ? wetFeet : rough) { atk += b.atk || 0; def += b.def || 0; sch += b.sch || 0; ts += b.spd || 0; } break; }
          case 'grow': { const g = c * Math.min(e[2], Math.floor(S.tick / (10 * SEC))); if (e[3] === 'sch') sch += g; else atk += g; break; }
          case 'kite': if (u.ord.t === 'move') atk += c; break;
          case 'point': for (const p of S.points) if (p.own === u.side && dist(p, u) <= p.r + 0.5) { atk += c.atk || 0; def += c.def || 0; break; } break;
          case 'three': { let e = 0; for (const o of U) if (o.on && o.side !== u.side && dist(o, u) < 3.2) e++; if (e && e < 3) { atk += c.atk || 0; def += c.def || 0; } break; }      // 三英战吕布: it takes three
          case 'lone': { let alone = true; for (const o of U) if (o.on && o.side === u.side && o !== u && dist(o, u) < 3.5) { alone = false; break; } if (alone) { atk += c.atk || 0; def += c.def || 0; } break; }
        }
      }
      if (u.mor < C.WAVER) atk -= 0.15;
      if (S.side[u.side].res < C.LAST) atk += C.LAST_ATK;
      let g = SPD[t]; if (g < 1) { g = Math.min(1, g + ts); if (AR.rough) g *= AR.rough; }
      if (S.wet) g *= 0.92;
      v.atk = atk; v.def = def; v.sch = sch; v.spd = AR.s * Math.max(0.3, spd) * g;
    }
    // auras: the best of each kind counts, never the sum
    for (let i = 0; i < n; i++) {
      const u = U[i]; if (!u.on) continue;
      let a = 0, d = 0, s = 0, r = 0, g = 0, w = 0;
      for (let j = 0; j < n; j++) {
        const o = U[j]; if (!o.on || j === i) continue;
        for (const e of passive(o)) {
          if (e[0] === 'aura' && o.side === u.side) { if (dist(o, u) <= e[1]) { const b = e[2]; if (b.atk > a) a = b.atk; if (b.def > d) d = b.def; if (b.spd > s) s = b.spd; if (b.reg > r) r = b.reg; if (b.regen > g) g = b.regen; } }
          else if (e[0] === 'awe' && o.side !== u.side) { if (e[2] > w && dist(o, u) <= e[1]) w = e[2]; }
        }
      }
      const v = out[i]; v.atk += a - w; v.def += d; v.spd *= 1 + s; v.reg += r; v.regen += g;
      for (const b of S.side[u.side].bonds) if (b[2] !== 'feud' && (b[0] === i || b[1] === i)) { const o = U[b[0] === i ? b[1] : b[0]]; if (o && o.on && dist(o, u) < 4) { v.atk += 0.04; v.def += 0.04; break; } }      // sworn brothers, kin, couples, friends side by side
      for (const z of S.zones) if (z.k === 'fort' && z.side === u.side && dist(z, u) <= z.r) { v.def += z.def; break; }
      if (v.atk < 0.4) v.atk = 0.4; if (v.def < 0.4) v.def = 0.4;
    }
    return out;
  }

  // ================================================================ damage ==
  const teff = u => u.f0 * (0.45 + 0.55 * u.T / u.T0);      // a unit that lost half its men still hits with 72 %
  function flankK(a, t) {
    const dx = a.x - t.x, dy = a.y - t.y, L = Math.sqrt(dx * dx + dy * dy) || 1, d = (dx * t.fx + dy * t.fy) / L;
    let k = t.st.conf ? C.FLANK : d > 0.25 ? 1 : d > -0.5 ? C.FLANK : C.REAR;
    if (k > 1) { if (FORMS[t.form].flank === 0) k = 1; else if (FORMS[a.form].side) k += FORMS[a.form].side; }
    return k;
  }
  function terrK(S, a, t, ranged) {
    const ta = terrAt(S, a.x, a.y), tt = terrAt(S, t.x, t.y);
    return 1 / TDEF[tt] * (ta === T.Hill && tt !== T.Hill && tt !== T.Castle ? 1.08 : 1) * (ranged && tt === T.Forest ? 0.85 : 1);
  }
  function vsK(u, t) { let k = 1; for (const e of passive(u)) { if (e[0] === 'vs' && t.war >= 80) k += e[2]; else if (e[0] === 'first' && u.ltg !== t.id) k += e[1]; } return k; }
  const stkOf = u => { for (const e of passive(u)) if (e[0] === 'stk') return e[1]; return 0; };
  function cdOf(u, slot, v, few) { return Math.round(abil(u, slot).cd * SEC * C.FEW_CD[few || 3] * (1 - (v ? v.cdr : 0)) * (1 - talSum(u, 'cd', slot)) * (1 - 0.02 * (u.rk - 1))); }

  function applyFoe(S, X, u, t, fx, slot, V, k0) {
    const v = V[u.id], now = S.tick, dur = 1 + talSum(u, 'dur', slot), ctl = v.ctl * dur * (slot === 3 && u.lv < LEVELS.u ? C.ULT_FIRST : 1), pw = powerOf(u, slot), rk = 1 + C.RANK * (u.rk - 1), free = t.st.free > now, tn = tuneOf(u);
    const hard = (key, s) => {
      if (free) return;
      if (t.st.steady > now) { addMod(t, 'slow', -0.2, now + Math.round(s * SEC * 0.6)); return; }
      const n = Math.round(s * ctl * SEC); t.st[key] = Math.max(t.st[key], now + n); t.st.steady = now + n + C.STEADY * SEC; u.ctl += n;
      if (t.cast) { const k = t.cast.slot; if (k === 3) t.ult = 60; else t.cd[k] = now + Math.round(cdOf(t, k, V[t.id], S.few) * 0.5); X.out.push({ e: 'break', u: t.id, by: u.id }); t.cast = null; }   // interrupted: most of the charge comes back
      t.dash = null;
    };
    let drain = 0; for (const e of fx) if (e[0] === 'drain') drain = e[1];
    for (const e of fx) {
      const c = e[1];
      switch (e[0]) {
        case 'dmg': {
          const o = e[3] || {}; let k = pw * (k0 || 1), d;
          if (o.low && t.T < t.T0 * 0.4) k *= 1 + o.low;
          if (o.expo && t.st.expo > now) k *= 1 + o.expo;
          if (o.pin && t.st.pin > now) k *= 1 + o.pin;
          if (o.burn && t.bn.length) k *= 1 + o.burn;
          if (FORMS[t.form].area) k *= FORMS[t.form].area;
          if (e[2] === 's') d = c * (C.SCH_SELF * u.f0 + C.SCH_FOE * t.T0) * u.sp * v.sch / t.sr * (1 + u.stk * stkOf(u)) * k;
          else d = c * (C.PHY_SELF * u.f0 + C.PHY_FOE * t.T0) * (0.72 + 0.28 * u.T / u.T0) * u.ap * v.atk / (t.dp * V[t.id].def) * (1 + (armK[u.arm][t.arm] - 1) * 0.85) * flankK(u, t) * terrK(S, u, t, false) * vsK(u, t) * k;
          X.hits.push({ s: u.id, t: t.id, d, cap: slot === 3 ? C.CAP_ULT : C.CAP, drain });
          break;
        }
        case 'stun': case 'conf': hard(e[0], c); break;
        case 'pin': if (!free && t.st.steady <= now) { const n = Math.round(c * ctl * SEC); t.st.pin = Math.max(t.st.pin, now + n); u.ctl += n >> 1; t.dash = null; } break;
        case 'sil': if (!free) { const n = Math.round(c * ctl * SEC); t.st.sil = Math.max(t.st.sil, now + n); u.ctl += n >> 1; } break;
        case 'taunt': if (!free) { const n = Math.round(c * ctl * SEC); t.st.taunt = now + n; t.tby = u.id; u.ctl += n >> 1; } break;
        case 'expo': t.st.expo = Math.max(t.st.expo, now + Math.round(c * dur * SEC)); break;
        case 'slow': if (!free) addMod(t, 'slow', -c, now + Math.round(e[2] * ctl * SEC)); break;
        case 'weak': case 'soft': addMod(t, e[0], -c * tn, now + Math.round(e[2] * dur * SEC)); break;
        case 'shake': X.mor.push([t.id, -c * v.shake * rk * tn * (0.4 + 0.6 * KIND[S.kind].pace)]); break;
        case 'burn': t.bn.push([now + Math.round(c * SEC), e[2] * u.sp * v.sch / t.sr * (C.SCH_SELF * u.f0 / t.T0 + C.SCH_FOE) * pw, u.id]); if (t.bn.length > 3) t.bn.shift(); break;
        case 'push': case 'pull': if (!free) { const dx = t.x - u.x, dy = t.y - u.y, L = Math.sqrt(dx * dx + dy * dy) || 1, s = e[0] === 'push' ? c : -Math.min(c, Math.max(0, L - 1.2)); shove(S, t, dx / L * s, dy / L * s); t.dash = null; } break;
      }
    }
  }
  function applyAlly(S, X, u, t, fx, slot, V) {
    const v = V[u.id], now = S.tick, dur = 1 + talSum(u, 'dur', slot), pw = powerOf(u, slot), tn = tuneOf(u);
    for (const e of fx) {
      const c = e[1];
      switch (e[0]) {
        case 'heal': X.heal.push([u.id, t.id, c * (0.35 * u.f0 + 0.65 * t.T0) * u.hp * v.heal * pw]); break;
        case 'shield': { const a = c * (0.35 * u.f0 + 0.65 * t.T0) * (0.75 + 0.25 * u.hp) * pw * KIND[S.kind].pace; if (a > t.sh) { t.sh = a; t.shT = now + Math.round(e[2] * dur * SEC); } break; }
        case 'atk': case 'def': case 'spd': addMod(t, e[0], e[0] === 'spd' ? c : c * tn, now + Math.round(e[2] * dur * SEC)); break;
        case 'mor': X.mor.push([t.id, c]); break;
        case 'clean': t.st.stun = t.st.conf = t.st.pin = t.st.sil = t.st.taunt = 0; t.bn = []; t.md = t.md.filter(m => m[1] > 0); break;
        case 'free': t.st.free = Math.max(t.st.free, now + Math.round(c * SEC)); t.st.pin = 0; t.md = t.md.filter(m => m[0] !== 'slow'); break;
        case 'cdr': for (let k = 0; k < 3; k++) if ((t !== u || k !== slot) && t.cd[k] > now) t.cd[k] = Math.max(now, t.cd[k] - Math.round(c * SEC)); break;
        case 'ult': t.ult = Math.min(100, t.ult + (t !== u || slot !== 3 ? c : 0)); break;
      }
    }
  }

  // who stands in the area of an ability used at (x, y)?
  function inShape(S, u, a, slot, x, y, side) {
    const out = [], size = 1 + talSum(u, 'size', slot), R = a.R * size;
    let fx = x - u.x, fy = y - u.y; const L = Math.sqrt(fx * fx + fy * fy); if (L > 0.01) { fx /= L; fy /= L; } else { fx = u.fx; fy = u.fy; }
    for (const t of S.units) {
      if (!t.on || t.side !== side) continue;
      const dx = t.x - u.x, dy = t.y - u.y, d = Math.sqrt(dx * dx + dy * dy), al = dx * fx + dy * fy, ac = Math.abs(dx * fy - dy * fx);
      let ok = false;
      switch (a.sh) {
        case 'circle': { const ex = t.x - x, ey = t.y - y; ok = ex * ex + ey * ey <= (R + 0.35) * (R + 0.35); break; }
        case 'nova': case 'team': ok = d <= R + 0.35; break;
        case 'cone': ok = d <= R + 0.35 && (d < 0.9 || al / d > 0.45); break;
        case 'line': ok = al > -0.4 && al <= R + 0.35 && ac <= (a.W || 0.9) * 0.5 * size + 0.45; break;
        case 'dash': ok = al > -0.2 && al <= R + 0.8 && ac <= 0.95; break;
      }
      if (ok) out.push(t);
    }
    return out;
  }
  function previewShape(S, id, slot, x, y) { const u = S.units[id], a = abil(u, slot); return inShape(S, u, a, slot, x, y, a.friendly || a.sh === 'team' ? u.side : 1 - u.side).map(t => t.id); }

  function fire(S, X, u, V) {
    const c = u.cast, slot = c.slot, a = abil(u, slot), foe = 1 - u.side, U = S.units; u.cast = null;
    const t1 = c.tgt >= 0 ? U[c.tgt] : null; let tx = c.x, ty = c.y;
    if (t1 && t1.on && (a.sh === 'strike' || a.sh === 'ally')) { tx = t1.x; ty = t1.y; }
    X.out.push({ e: 'cast', u: u.id, slot, x: tx, y: ty }); u.busy = S.tick;
    if (a.wind) { const dx = tx - u.x, dy = ty - u.y, L = Math.sqrt(dx * dx + dy * dy) || 1; S.wind = { x: dx / L, y: dy / L }; X.out.push({ e: 'wind' }); }
    if (a.sh === 'dash') {
      let dx = tx - u.x, dy = ty - u.y, L = Math.sqrt(dx * dx + dy * dy); if (L < 0.05) { dx = u.fx; dy = u.fy; L = 1; }
      const R = a.R * (1 + talSum(u, 'size', slot)), len = a.thru || a.back ? R : Math.min(R, Math.max(1.5, L + 0.3));
      if (a.back) for (const t of U) if (t.on && t.side === foe && dist(t, u) < 2.6) applyFoe(S, X, u, t, a.foe, slot, V);
      u.dash = { x: dx / L, y: dy / L, left: len, slot, hit: [] };
    } else if (a.sh === 'strike') { if (t1 && t1.on && dist(u, t1) <= a.r + 1.4) applyFoe(S, X, u, t1, a.foe, slot, V); }
    else if (a.sh === 'ally') { const t = t1 && t1.on ? t1 : u; applyAlly(S, X, u, t, a.ally, slot, V); if (a.near) for (const o of U) if (o.on && o.side === foe && dist(o, t) < 2.8) applyFoe(S, X, u, o, a.near, slot, V); }
    else {
      if (a.jump) { const p = freeNear(S.map, S.W, S.H, Math.round(tx), Math.round(ty)); if (field(S, u.side, cellOf(S, p.x, p.y), 0)[cellOf(S, u.x, u.y)] < 1e9) { u.x = p.x; u.y = p.y; X.out.push({ e: 'jump', u: u.id }); } }
      if (a.foe) for (const t of inShape(S, u, a, slot, tx, ty, foe)) applyFoe(S, X, u, t, a.foe, slot, V);
      if (a.ally) for (const t of a.sh === 'team' ? inShape(S, u, a, slot, tx, ty, u.side) : U.filter(o => o.on && o.side === u.side && dist(o, u) < 3.5)) applyAlly(S, X, u, t, a.ally, slot, V);
    }
    if (a.self) applyAlly(S, X, u, u, a.self, slot, V);
    if (a.near && a.sh !== 'ally') for (const t of U) if (t.on && t.side === foe && dist(t, u) < 2.6) applyFoe(S, X, u, t, a.near, slot, V);
    if (a.team && a.ally && a.sh === 'dash') for (const t of U) if (t.on && t.side === u.side && dist(t, u) < a.team) applyAlly(S, X, u, t, a.ally, slot, V);
    if (a.zone) {
      const z = a.zone, dur = Math.round(z.s * SEC * (1 + talSum(u, 'dur', slot))), pw = powerOf(u, slot) * (z.k === 'fire' ? V[u.id].fire * V[u.id].sch : V[u.id].heal);
      const add = (x, y, r) => { if (S.zones.length < 26) S.zones.push({ id: S.zid++, k: z.k, x, y, r, until: S.tick + dur, side: u.side, by: u.id, c: z.c * pw, def: z.def || 0, gen: 0 }); };
      if (z.line) { const dx = tx - u.x, dy = ty - u.y, L = Math.sqrt(dx * dx + dy * dy) || 1; for (let s = 1.6; s <= a.R; s += 1.9) add(u.x + dx / L * s, u.y + dy / L * s, 1.05); }
      else add(tx, ty, a.R * (1 + talSum(u, 'size', slot)));
    }
    if (stkOf(u)) u.stk = slot === 3 ? 0 : Math.min(3, u.stk + 1);
  }

  // ================================================================ orders ==
  function castable(S, u, slot) {
    const a = abil(u, slot);
    if (!a || !u.on || u.cast || u.dash) return false;
    if (slot < 3 && u.lv < LEVELS.a[slot]) return false;
    if (slot === 3 ? u.ult < 100 : u.cd[slot] > S.tick) return false;
    return u.st.stun <= S.tick && u.st.conf <= S.tick && u.st.sil <= S.tick;
  }
  const reachOf = a => (a.sh === 'strike' || a.sh === 'ally' || a.sh === 'circle' ? a.r : a.sh === 'self' ? 99 : a.R);
  function order(S, o, X) {
    if (o.t === 'plan') { if (o.wait) { const p = S.side[o.side].plans[o.i || 0]; if (p) p.arm = o.wait; } else openPlan(S, X, o.side, o.i || 0, o.x, o.y); return; }      // wait: standing order, the pouch opens at the first good moment (1 good, 2 very good)
    if (o.t === 'leave') { leave(S, X, o.side); return; }
    const u = S.units[o.u]; if (!u || !u.on) return;
    if (o.t === 'stance' || o.t === 'auto') { u[o.t] = o.v; return; }
    if (o.t === 'form') { if (FORMS[o.v] && o.v !== u.form) { u.form = o.v; u.formAt = S.tick + 3 * SEC; } return; }
    if (o.t === 'arm') { u.armed = o.tgt === undefined ? -1 : o.tgt; return; }                       // 预令: release the ultimate on this unit as soon as it is charged
    if (o.t === 'duel') { duel(S, u, S.units[o.tgt], o.win, X); return; }
    if (o.quick && u.cd[5] <= S.tick && u.st.pin <= S.tick) { u.cd[5] = S.tick + C.QUICK_CD * SEC; addMod(u, 'quick', C.QUICK, S.tick + Math.round(C.QUICK_S * SEC)); u.br = Math.max(0, u.br - C.BR_QUICK); X.out.push({ e: 'quick', u: u.id }); }
    const n = { t: o.t };
    for (const k of ['x', 'y', 'tgt', 'slot', 'pt', 'g', 'fl']) if (o[k] !== undefined) n[k] = o[k];
    if (o.t === 'cast') {
      if (u.cast && u.cast.slot === o.slot) return;
      n.at = S.tick;
      if (o.q) { if (u.q.length < 3) u.q.push(n); } else if (u.ord.t === 'cast') u.ord = n; else { u.q.unshift(u.ord); if (u.q.length > 3) u.q.length = 3; u.ord = n; }   // after the ability the old order goes on
      return;
    }
    if (o.q) { if (u.q.length < 3) u.q.push(n); return; }
    if (u.ord.t === 'cast' && !o.force) { u.q = [n]; return; }
    u.ord = n; u.q = [];
  }
  function next(u) { u.ord = u.q.length ? u.q.shift() : { t: 'hold' }; if (u.ord.t === 'cast') u.ord.at = undefined; }
  // a duel 单挑: the battle stands still while the one-on-one mode is played; its result comes back as this order.
  // Without a result the dice decide (same odds that the button shows). One duel per side and battle.
  function duelOdds(a, b) { return clamp(0.5 + (a.war - b.war) * 0.018 + (a.T / a.T0 - b.T / b.T0) * 0.1, 0.08, 0.92); }
  function duelOk(S, a, b) { return !!(a && b && a.on && b.on && a.side !== b.side && a.war >= 70 && b.war >= 70 && !S.side[a.side].duel && dist(a, b) <= 3.4); }
  function duel(S, a, b, win, X) {
    if (!duelOk(S, a, b)) return;
    S.side[a.side].duel = 1; const w = win === undefined ? rnd(S) < duelOdds(a, b) : !!win, y = w ? a : b, n = w ? b : a;
    n.mor -= 24; n.st.sil = S.tick + 4 * SEC; n.T = Math.max(n.T0 * 0.09, n.T - n.T0 * 0.06); S.side[n.side].res -= 7; y.mor = Math.min(100, y.mor + 12); y.ult = Math.min(100, y.ult + 25); n.lastBy = y.id;
    X.out.push({ e: 'duel', win: y.id, lose: n.id });
  }

  // ================================================================ one tick ==
  function step(S, orders) {
    const out = []; if (S.over) return out;
    const K = KIND[S.kind], X = { hits: [], heal: [], mor: [], out }, now = S.tick, U = S.units, N = U.length;
    if (orders) for (const o of orders) order(S, o, X);
    // the computer decides from the same picture for both sides, then both sides' orders are carried out
    let ai = null;
    for (let s = 0; s < 2; s++) if (S.side[s].ctrl === 'ai' && thinks(S, s, now, S.side[s].diff)) ai = (ai || []).concat(aiThink(S, s, S.side[s].diff));
    // "own initiative" 临机: the officers of a player do the small reflexes themselves, in the same way in turns and in real time:
    // auto 1 = uses its three abilities, steps out of marked areas, finds a new task when its order is done; auto 2 = also the ultimate.
    // Orders of the player always come first; a unit under a move order does not stop for abilities.
    for (let s = 0; s < 2; s++) if (S.side[s].ctrl !== 'ai' && thinks(S, s, now, 'self') && U.some(u => u.side === s && u.on && u.auto)) ai = (ai || []).concat(aiThink(S, s, 'self').filter(o => o.u !== undefined && initiative(U[o.u], o)));
    if (now % SEC === 3) for (let s = 0; s < 2; s++) if (S.side[s].ctrl !== 'ai' && S.side[s].plans.some(p => p.arm && !p.at)) { const L = [[], []], w = []; for (const u of U) if (u.on) L[u.side].push(u); planThink(S, s, DIFF[S.side[s].plans.some(p => p.arm > 1) ? 'hard' : 'normal'], L[s], L[1 - s], w); for (const o of w) if (o.t === 'plan' && S.side[s].plans[o.i].arm) (ai || (ai = [])).push(o); }
    if (ai) for (const o of ai) order(S, o, X);
    for (const u of U) if (!u.on && u.back && now >= u.back) rally(S, X, u);
    for (const u of U) if (u.on && u.armed >= 0) {
      const t = U[u.armed]; if (!t || !t.on) u.armed = -1; else if (castable(S, u, 3) && dist(t, u) <= reachOf(abil(u, 3)) + 1.5) { u.armed = -1; order(S, { u: u.id, t: 'cast', slot: 3, tgt: abil(u, 3).sh === 'strike' || abil(u, 3).sh === 'ally' ? t.id : undefined, x: t.x, y: t.y }, X); }
    }
    const V = views(S);
    if (!S.dec && now > 0 && (now >= K.dec * SEC * (S.few < 3 ? 0.85 : 1) || Math.min(S.side[0].res, S.side[1].res) <= C.DEC_RES)) { S.dec = now; out.push({ e: 'decisive' }); }     // 决战时刻


    // ---- 1. act: cast, charge, walk, strike (positions change here, damage is only collected)
    for (let q = 0; q < N; q++) { const u = U[now & 1 ? N - 1 - q : q]; if (u.on) act(S, X, u, V, now); }

    // ---- 2. bodies do not overlap
    for (let i = 0; i < N; i++) {
      const a = U[i]; if (!a.on || a.dash) continue;
      for (let j = i + 1; j < N; j++) {
        const b = U[j]; if (!b.on || b.dash) continue;
        const dx = b.x - a.x, dy = b.y - a.y, d2 = dx * dx + dy * dy, min = a.side === b.side ? 0.85 : 1.0;
        if (d2 >= min * min) continue;
        const d = Math.sqrt(d2), p = (min - d) * 0.25, ux = d > 0.001 ? dx / d : 0, uy = d > 0.001 ? dy / d : 1;
        shove(S, a, -ux * p, -uy * p); shove(S, b, ux * p, uy * p);
      }
    }

    // ---- 3. once a second: fire, burning, towers, points, morale, charge of the ultimates
    if (now % SEC === 5) second(S, X, V, now, K);

    // ---- 4. apply what was collected
    for (const h of X.hits) hurt(S, X, h, V);
    for (const h of X.heal) { const u = U[h[0]], t = U[h[1]]; if (!t.on) continue; let a = h[2] * K.pace * C.FEW_PACE[S.few]; if (a > t.T0 * 0.008) { if (now - t.healAt < C.HEAL_REST * SEC) a *= C.HEAL_AGAIN; t.healAt = now; } a = Math.min(a, t.T0 - t.T); if (a > 0) { t.T += a; t.mor = Math.min(100, t.mor + a / t.T0 * 100 * C.MOR_HEAL); u.healed += a; u.ult = Math.min(100, u.ult + a / t.T0 * C.ULT_DEAL * 0.9); } }
    for (const m of X.mor) { const t = U[m[0]]; if (t.on) t.mor = Math.min(100, t.mor + m[1]); }
    for (const u of U) if (u.on && u.mor < 5 && S.side[u.side].boats > now) u.mor = 5;              // the boats burn: for 20 s nobody runs
    for (const u of U) if (u.on && (u.mor <= 0 || u.T < u.T0 * 0.08)) rout(S, X, u, V);
    for (const u of U) { if (!u.on) continue; if (u.md.length) u.md = u.md.filter(m => m[2] > now); if (u.sh && u.shT <= now) u.sh = 0; if (u.duo && u.duo <= now) u.duo = 0; }

    // ---- 5. the end
    S.tick++;
    { const d = S.side[0].res - S.side[1].res; if (-d > S.side[0].low) S.side[0].low = -d; if (d > S.side[1].low) S.side[1].low = d; }      // how far behind a side has been (feats)
    if (S.over) return out;
    const a = S.side[0].res, b = S.side[1].res;
    const left = [0, 0]; for (const u of U) if (u.on || u.back) left[u.side] = 1;                        // nobody left and nobody coming back: no mopping up
    for (let s = 0; s < 2; s++) if (!left[s] && S.side[s].res > 0) S.side[s].plans.forEach((p, i) => { if (!p.at && (p.k === 'ambush' || p.k === 'raid')) { openPlan(S, X, s, i); left[s] = 1; } });      // the last card plays itself
    if (a <= 0 || b <= 0 || !left[0] || !left[1]) finish(S, !left[0] ? 1 : !left[1] ? 0 : a > b ? 0 : 1, 'resolve', out);
    else if (S.tick >= K.end * SEC && !(S.kind === 'siege' && S.points[0].pr > 0 && S.tick < (K.end + 20) * SEC)) finish(S, S.kind !== 'siege' && a > b ? 0 : 1, 'time', out);
    return out;
  }
  // the computer thinks at fixed intervals, and once more shortly after an enemy ultimate was announced
  function thinks(S, side, now, diff) { const D = DIFF[diff] || DIFF.normal; if (now % D.every === 0) return true; if (D.react) for (const u of S.units) if (u.cast && u.cast.slot === 3 && u.side !== side && now - u.cast.at === D.react) return true; return false; }
  function initiative(u, o) {
    if (!u.auto) return false; if (u.auto === 2) return true;
    const idle = u.ord.t === 'hold' && !u.q.length;
    if (o.t === 'cast') return o.slot !== 3 && (idle || u.ord.t === 'attack' || u.ord.t === 'point' || u.ord.t === 'gate' || u.ord.t === 'shut');
    if (o.force) return true;                     // steps aside ...
    if (o.q) return true;                         // ... and goes on with the old order
    return idle;
  }
  function finish(S, win, why, out) {
    S.over = { win, why }; for (const s of S.side) s.res = Math.max(0, s.res);
    out.push({ e: 'over', win, why });
  }

  function act(S, X, u, V, now) {
    const U = S.units, v = V[u.id], AR = ARMS[u.arm], st = u.st;
    if (st.stun > now) { u.run = 0; return; }
    if (st.conf > now) {                            // confused: stands still and strikes at whoever is closest, friend or foe
      u.run = 0;
      if (u.atkAt <= now) { u.atkAt = now + Math.round(AR.i * SEC); let b = null, bd = 1.9; for (const t of U) if (t.on && t !== u) { const d = dist(u, t); if (d < bd) { bd = d; b = t; } } if (b) basic(S, X, u, b, V, 0.6); }
      return;
    }
    if (u.dash) {
      const D = u.dash, a = abil(u, D.slot), sp = Math.min(0.62, D.left), nx = clamp(u.x + D.x * sp, 0, S.W - 1), ny = clamp(u.y + D.y * sp, 0, S.H - 1);
      if (blocked(S, u.side, Math.floor(nx + 0.5), Math.floor(ny + 0.5))) { u.dash = null; return; }
      u.x = nx; u.y = ny; D.left -= sp;
      if (!a.back) {
        u.fx = D.x; u.fy = D.y;
        for (const t of U) if (t.on && t.side !== u.side && D.hit.indexOf(t.id) < 0 && dist(t, u) < 1.05) {
          D.hit.push(t.id); applyFoe(S, X, u, t, a.foe, D.slot, V, D.hit.length > 1 ? 0.75 : 1);
          if (!a.thru && D.hit.length >= (D.slot === 3 ? 3 : 1)) { D.left = 0; break; }
        }
      }
      if (D.left <= 0.01) u.dash = null;
      return;
    }
    if (u.cast) { u.run = 0; if (now >= u.cast.fire) fire(S, X, u, V); return; }
    let O = u.ord;
    if (O.t === 'cast') {
      if (O.at === undefined) O.at = now;
      const a = abil(u, O.slot), t = O.tgt >= 0 ? U[O.tgt] : null;
      if (castable(S, u, O.slot) && now - O.at <= 60 && !(O.tgt >= 0 && !(t && t.on))) {
        const x = t ? t.x : O.x === undefined ? u.x : O.x, y = t ? t.y : O.y === undefined ? u.y : O.y, dx = x - u.x, dy = y - u.y, d = Math.sqrt(dx * dx + dy * dy);
        const reach = a.sh === 'strike' || a.sh === 'ally' || a.sh === 'circle' ? a.r + 0.35 : a.sh === 'cone' ? a.R + 0.1 : a.sh === 'nova' && t ? a.R : 99;
        if (d > reach && st.pin <= now) { walk(S, u, x, y, reach - 0.1, v); return; }
        if (d <= reach) {
          u.cast = { slot: O.slot, x, y, tgt: t ? t.id : -1, at: now, fire: now + Math.round(a.w * (O.slot === 3 ? C.ULT_WIND : 1) * SEC) };
          if (a.back) { let e = null, bd = 9; for (const o of U) if (o.on && o.side !== u.side) { const q = dist(o, u); if (q < bd) { bd = q; e = o; } } if (e) { u.cast.x = u.x + (u.x - e.x); u.cast.y = u.y + (u.y - e.y); } }
          else if (d > 0.05) { u.fx = dx / d; u.fy = dy / d; }
          if (O.slot === 3) { u.ult = 0; X.out.push({ e: 'ultstart', u: u.id, at: u.cast.fire }); if (!u.duo) duo(S, X, u, x, y); } else u.cd[O.slot] = now + cdOf(u, O.slot, v, S.few);
          next(u); u.run = 0;
          if (now >= u.cast.fire) fire(S, X, u, V);
          return;
        }
      }
      next(u); O = u.ord; if (O.t === 'cast') return;
    }
    // whom to fight
    let tgt = null; const canMove = st.pin <= now, reach = AR.r > 0 ? AR.r + (terrAt(S, u.x, u.y) === T.Hill ? 0.5 : 0) : C.MELEE;
    if (st.taunt > now && U[u.tby] && U[u.tby].on) tgt = U[u.tby];
    else if (O.t === 'attack') { tgt = U[O.tgt]; if (!tgt || !tgt.on) { next(u); O = u.ord; tgt = null; if (O.t === 'cast') return; } }
    if (O.t === 'rest' && !tgt) {                    // 换气: fall back and catch breath, then go on with the next order
      if (u.br >= 78) { next(u); return; }
      const d = dist(O, u); if (d > 0.5 && canMove) { walk(S, u, O.x, O.y, 0.3, v); return; }
      const t = nearest(S, u, reach); if (!t) { u.run = 0; return; } tgt = t;
    }
    if (O.t === 'shut' && !tgt) {                    // 闭门: the defenders close a way again
      const g = S.gates[O.g];
      if (!g || u.side !== 1 || g.hp > 0) { next(u); return; }
      const p = { x: g.x + 1, y: g.y }, d = dist(p, u); tgt = nearest(S, u, C.MELEE);
      if (!tgt && d > 0.6 && canMove) { walk(S, u, p.x, p.y, 0.3, v); return; }
      if (!tgt) { u.run = 0; return; }              // progress is counted once a second, in ways()
    }
    if (O.t === 'torch' && !tgt) {                   // 焚毁: burn a building in the suburb rather than leave it to the enemy
      const p = S.points[O.pt]; if (!p || p.k === 'ash' || p.k === 'keep' || p.k === 'camp') { next(u); return; }
      if (dist(p, u) > 1 && canMove) { walk(S, u, p.x, p.y, 0.6, v); return; }
      if (O.at === undefined) O.at = now; if (now - O.at >= 25) { if (p.own === 1) S.side[1].burnt++; p.was = p.k; p.k = 'ash'; p.own = -1; p.pr = 0; X.out.push({ e: 'torch', u: u.id, k: p.was }); next(u); }
      return;
    }
    if (O.t === 'gate' && !tgt) {
      const g = S.gates[O.g];
      if (g && g.hp > 0) {
        const d = dist(g, u), wall = g.k !== 'gate', W = S.works || {};
        if (d > 1.3) { if (canMove) walkWay(S, u, g, v); }
        else {
          u.busy = now; u.fx = (g.x - u.x) / (d || 1); u.fy = (g.y - u.y) / (d || 1);
          if (u.atkAt <= now) {                       // ram and axes against the gate, ladders against the wall; elephants and engines for the one, men on foot for the other
            u.atkAt = now + SEC; let man = 0; if (u.x < g.x) for (const t of U) if (t.on && t.side === 1 && t.x > g.x - 0.5 && dist(t, g) < 2.4) man++;
            const k = wall ? (AR.b === 'cav' ? 0.5 : AR.b === 'arc' ? 0.7 : 1) * (W.ladders ? C.WORK : 1) : (AR.b === 'arc' ? 0.7 : AR.b === 'cav' ? 0.85 : 1) * (AR.siege || 1) * (W.ram ? C.WORK : 1) * (S.points[2] && S.points[2].k === 'smithy' && S.points[2].own === 0 ? 1.25 : 1);
            g.hp -= teff(u) * C.BASE * 0.9 * k * v.atk * (0.6 + 0.4 * u.ap / 130) * (1 - C.MAN * Math.min(2, man)) * (u.x > g.x ? 2 : 1);
            if (g.hp <= 0) wayOpen(S, X, g);
          }
        }
        return;
      }
      next(u); O = u.ord; if (O.t === 'cast') return;
    }
    if ((O.t === 'move' || O.t === 'point') && !tgt) {
      const p = O.t === 'point' ? S.points[O.pt] : O, d = dist(p, u);
      if (d > 0.5 && canMove) {
        if (O.t === 'point') tgt = nearest(S, u, C.MELEE);
        if (!tgt) { const left = walk(S, u, p.x, p.y, 0.3, v); if (O.t === 'move' && left <= 0.5) next(u); if (AR.mobile) { const t = nearest(S, u, reach); if (t) shoot(S, X, u, t, V, 1); } return; }
      } else if (O.t === 'move') next(u);
    }
    if (!tgt) { const k = u.tg >= 0 ? U[u.tg] : null; tgt = k && k.on && dist(k, u) <= reach ? k : nearest(S, u, O.t === 'hold' && u.stance === 'free' ? Math.max(reach, 3.4) : reach); }
    if (!tgt) { u.run = 0; return; }
    u.tg = tgt.id;
    const d = dist(tgt, u);
    if (O.t === 'attack' && O.fl && AR.r === 0 && canMove && d > 0.9 && d < 6) {          // 绕后: around the enemy, not through his front
      const al = ((u.x - tgt.x) * tgt.fx + (u.y - tgt.y) * tgt.fy) / d;
      if (al > -0.45) { const c = (u.x - tgt.x) * -tgt.fy + (u.y - tgt.y) * tgt.fx >= 0 ? 1 : -1, r = al > 0.35 ? 1.9 : 1.2, px = tgt.x - tgt.fy * c * r - tgt.fx * (al > 0.35 ? 0.2 : 1.3), py = tgt.y + tgt.fx * c * r - tgt.fy * (al > 0.35 ? 0.2 : 1.3); if (O.at === undefined) O.at = now; if (now - O.at < 45 && !blocked(S, u.side, Math.floor(px + 0.5), Math.floor(py + 0.5))) { walk(S, u, px, py, 0.25, v); return; } }
    }
    if (d > reach) { if (canMove && (O.t === 'attack' || O.t === 'hold' || O.t === 'shut' || st.taunt > now)) walk(S, u, tgt.x, tgt.y, reach - 0.05, v); if (AR.mobile) { const t = nearest(S, u, reach); if (t) shoot(S, X, u, t, V, 1); } return; }
    if (AR.r > 0 && S.kind !== 'siege' && !clear(S, u.side, u.x, u.y, tgt.x, tgt.y)) { if (canMove) walk(S, u, tgt.x, tgt.y, 1, v); return; }
    shoot(S, X, u, tgt, V, 0);
  }
  function walkWay(S, u, g, v) { walk(S, u, u.x < g.x ? g.x - 1 : g.x + 1, g.y, 0.2, v); }              // to the free cell before a shut way, on the own side of the wall
  // a duo attack 合击: a bonded friend close by whose ultimate is ready strikes with it
  function duo(S, X, u, x, y) {
    for (const b of S.side[u.side].bonds) {
      if (b[2] === 'feud' || (b[0] !== u.id && b[1] !== u.id)) continue; const o = S.units[b[0] === u.id ? b[1] : b[0]];
      if (!o || !o.on || dist(o, u) > 5 || o.ult < C.DUO) continue; const had = o.ult; o.ult = 100; if (!castable(S, o, 3)) { o.ult = had; continue; }      // a friend joins in as soon as his own bar is more than half full
      const a = abil(o, 3), foe = a.foe && a.sh === 'strike' ? nearest(S, o, a.r + 1.5) : null; if (a.sh === 'strike' && !foe) { o.ult = had; continue; }
      u.duo = o.duo = S.tick + 70; const own = a.sh === 'team' || a.sh === 'self' || a.sh === 'nova';
      if (o.ord.t !== 'cast') o.q.unshift(o.ord); if (o.q.length > 3) o.q.length = 3;
      o.ord = { t: 'cast', slot: 3, x: own ? o.x : foe ? foe.x : x, y: own ? o.y : foe ? foe.y : y, at: S.tick }; if (foe) o.ord.tgt = foe.id;
      X.out.push({ e: 'duo', u: u.id, by: o.id }); return;
    }
  }
  function nearest(S, u, r) {
    let best = null, bd = r;
    for (const t of S.units) if (t.on && t.side !== u.side) { const d = dist(t, u); if (d <= bd) { if (S.gates.length && d > C.MELEE && ARMS[u.arm].r === 0 && !clear(S, u.side, u.x, u.y, t.x, t.y)) continue; bd = d; best = t; } }
    return best;
  }
  function shoot(S, X, u, t, V, moving) {
    if (u.atkAt > S.tick) return;
    u.atkAt = S.tick + Math.round(ARMS[u.arm].i * SEC * (moving ? 1.35 : 1));
    basic(S, X, u, t, V, 1);
    if (!moving) { const d = dist(u, t) || 1; u.fx = (t.x - u.x) / d; u.fy = (t.y - u.y) / d; }
    u.run = 0;
  }
  function basic(S, X, u, t, V, k0) {
    const AR = ARMS[u.arm], v = V[u.id], ranged = AR.r > 0;
    let k = k0 * AR.i * armK[u.arm][t.arm] * flankK(u, t) * terrK(S, u, t, ranged) * vsK(u, t);
    if (ranged) { if (dist(u, t) < 1.5) k *= 0.72; if (ARMS[t.arm].arrow) k *= ARMS[t.arm].arrow; }     // archers caught in melee
    if (AR.charge && u.run > 2.6) k *= C.CHARGE + v.chg;
    if (v.dec) k *= C.DEC_DMG;
    if (rnd(S) < u.crit) k *= 1.5;
    k *= 0.94 + rnd(S) * 0.12;
    X.hits.push({ s: u.id, t: t.id, d: teff(u) * C.BASE * u.ap * v.atk / (t.dp * V[t.id].def) * k, melee: !ranged });
    u.ltg = t.id; u.nAtk++; u.busy = t.busy = S.tick; if (armK[t.arm][u.arm] > 1) u.br -= AR.i * C.BR_FIGHT * (C.BR_COUNTER - 1);
    for (const e of passive(u)) if (e[0] === 'nth' && u.nAtk % e[1] === 0) applyFoe(S, X, u, t, e[2], -1, V);
  }
  function hurt(S, X, h, V) {
    const U = S.units, t = U[h.t]; if (!t.on) return;
    const s = h.s >= 0 ? U[h.s] : null, foe = s && s.side !== t.side; let d = h.g ? h.d : h.d * KIND[S.kind].pace * C.FEW_PACE[S.few]; if (h.cap) d = Math.min(d, t.T0 * h.cap);
    if (t.st.expo > S.tick) d *= 1.18;
    if (!h.g) for (const g of U) if (g.on && g.side === t.side && g !== t) {        // a bodyguard takes part of the blow
      let e = null; for (const q of passive(g)) if (q[0] === 'guard') e = q;
      if (e && g.T > g.T0 * 0.25 && dist(g, t) <= e[1]) { const p = d * e[2]; d -= p; hurt(S, X, { s: h.s, t: g.id, d: p * 0.8, g: 1 }, V); break; }
    }
    if (t.sh > 0) { const a = Math.min(t.sh, d); t.sh -= a; d -= a; if (foe) s.ult = Math.min(100, s.ult + a / t.T0 * C.ULT_DEAL * 0.5); }
    d = Math.min(d, t.T); if (d <= 0) return;
    lose(S, t, d); t.taken += d; if (h.s >= 0) t.lastBy = h.s;
    t.ult = Math.min(100, t.ult + d / t.T0 * C.ULT_TAKE);
    if (foe) { s.dealt += d; s.ult = Math.min(100, s.ult + d / t.T0 * C.ULT_DEAL); if (h.drain) s.T = Math.min(s.T0, s.T + d * h.drain); }
    if (foe && h.melee && s.on) for (const e of passive(t)) if (e[0] === 'thorn') { const r = Math.min(d * e[1], s.T * 0.5); lose(S, s, r); t.dealt += r; }
    if (d > t.T0 * 0.03) X.out.push({ e: 'hit', u: t.id, by: h.s, d: Math.round(d) });
  }
  function lose(S, t, d) { t.T -= d; t.mor -= d / t.T0 * 100 * C.MOR_LOSS * (S.side[t.side].boats > S.tick ? 0.3 : 1); S.side[t.side].res -= d / S.side[t.side].T0 * C.RES_LOSS * (S.kind === 'siege' ? C.LOSS_SG : 1); }
  function rout(S, X, u, V) {
    u.on = 0; u.cast = u.dash = null; u.falls++; u.sur = 0;     // the first time the men rally at their camp, the second time they are gone
    const side = S.side[u.side], k = u.lastBy >= 0 ? S.units[u.lastBy] : null, en = S.side[1 - u.side];
    u.back = u.falls === 1 && u.wait !== 'gone' && side.boats === 0 ? S.tick + Math.round((KIND[S.kind].rally - (S.city && u.side === 1 ? 2 * (S.city.barracks - 2) : 0)) * SEC) + (en.cut > S.tick ? C.CUT_DELAY * SEC : 0) : 0;      // burned boats: nobody returns
    side.res -= (S.kind === 'siege' ? C.ROUT_SG : 1) * (u.back ? C.RES_ROUT[0] : u.falls === 1 && side.boats ? C.BOATS_RES : C.RES_ROUT[1]) * u.T0 / side.T0 + (u.lead ? C.RES_LEAD : 0); if (u.back && en.cut > S.tick) u.cutb = 1;
    if (k && k.side !== u.side) { k.routs++; k.ult = Math.min(100, k.ult + 12); }
    for (const o of S.units) {
      if (!o.on) continue; const d = dist(o, u);
      if (o.side === u.side) { if (d < C.MOR_NEAR_R) o.mor -= C.MOR_NEAR; continue; }
      if (d < 3) u.sur++;                                       // how surrounded the unit was: used for capture after the battle
      if (d < C.MOR_NEAR_R) o.mor = Math.min(100, o.mor + 5);
      if (d < 4) for (const e of passive(o)) if (e[0] === 'kill') applyAlly(S, { heal: [], mor: [] }, o, o, e[1], -1, V);
    }
    for (const b of side.bonds) if (b[2] !== 'feud' && (b[0] === u.id || b[1] === u.id)) { const o = S.units[b[0] === u.id ? b[1] : b[0]]; if (o && o.on) { addMod(o, 'atk', 0.15, S.tick + 8 * SEC); o.st.free = Math.max(o.st.free, S.tick + 8 * SEC); o.br = Math.max(o.br, C.BR_HIGH); X.out.push({ e: 'fury', u: o.id }); } }      // 雪恨: the friend goes wild
    if (!S.first) S.first = S.tick;
    X.out.push({ e: 'rout', u: u.id, by: k ? k.id : -1, lead: u.lead, last: u.back ? 0 : 1 });
  }
  function rally(S, X, u) {                                     // 重整旗鼓: back at the own camp with the survivors and some stragglers, and with fresh breath
    let at = { x: u.sx, y: u.sy }; if (S.kind === 'siege' && u.side === 0 && C.GATE_RALLY) { const g = S.gates.find(q => q.hp <= 0); if (g) at = { x: g.x - 2, y: g.y }; }      // an open way is also the attackers' gathering place: their beaten units come back there, not at the far camp
    const p = freeNear(S.map, S.W, S.H, at.x | 0, at.y | 0); let k = C.RALLY_T; for (const o of S.units) if (o.on && o.side === u.side && o !== u) { let m = ROLE_MOD[o.role].rally || 0; for (const e of passive(o)) if (e[0] === 'rally') m += e[1]; if (C.RALLY_T + m > k) k = C.RALLY_T + m; }      // 伤兵营: a steward on the field brings more of them back
    if (S.city && u.side === 1) k += 0.05 * (S.city.barracks - 2); if (u.cutb) { k *= C.CUT_K; u.cutb = 0; }
    u.on = 1; u.back = 0; u.x = p.x; u.y = p.y; u.fx = u.side === 0 ? 1 : -1; u.fy = 0; u.T += (u.T0 - u.T) * k; u.mor0 *= C.RALLY_M; u.mor = u.mor0; u.br = 100; u.busy = -99;
    u.sh = u.run = 0; u.md = []; u.bn = []; u.q = []; u.ord = { t: 'hold' }; u.tg = -1; u.st = { stun: 0, conf: 0, pin: 0, sil: 0, expo: 0, steady: 0, free: S.tick + 2 * SEC, taunt: 0 };
    X.out.push({ e: 'rally', u: u.id });
  }

  // ================================================================ sealed plans 锦囊 ==
  // One an army, chosen before the battle. Both sides always see that the other pouch is still shut; the scouts name three possible contents.
  // A pouch may be opened once the first unit has routed or after a third of the usual time. Every plan has an answer (see DESIGN.md).
  const planTime = S => Math.round(KIND[S.kind].dec * SEC * (S.kind === 'siege' ? 0.30 : 0.36));
  const planReady = (S, side, i) => { const p = S.side[side].plans[i || 0]; return !!p && !p.at && (S.tick >= planTime(S) || S.first > 0); };
  function appear(S, u, x, y) { u.on = 1; u.wait = 'gone'; u.x = u.sx = x; u.y = u.sy = y; u.br = 100; }
  // where a hidden force may come from: woods and the rims of the field, never closer than 3 tiles to an enemy
  function ambushSpots(S, side) {
    const out = [], W = S.kind === 'siege' ? WX - 2 : S.W, far = (x, y) => S.units.every(u => !u.on || u.side === side || (u.x - x) * (u.x - x) + (u.y - y) * (u.y - y) > 9);
    const add = (x, y) => { if (SPD[S.map[y * S.W + x]] > 0 && far(x, y) && !out.some(p => Math.abs(p.x - x) + Math.abs(p.y - y) < 4)) out.push({ x, y }); };
    for (let y = 1; y < S.H - 1; y++) for (let x = 2; x < W - 2; x++) if (S.map[y * S.W + x] === T.Forest) add(x, y);
    for (const y of [1, S.H - 2]) for (let x = 3; x < W - 2; x += 2) add(x, y);
    return out.slice(0, 14);
  }
  function openPlan(S, X, side, i, x, y) {
    const me = S.side[side], en = S.side[1 - side], p = me.plans[i], now = S.tick, U = S.units; if (!p || p.at || S.over) return;
    if (!planReady(S, side, i) && U.some(u => u.side === side && (u.on || u.back))) return;
    if (p.k === 'ambush' || p.k === 'raid') {
      const h = U.find(u => u.side === side && u.wait === 'ambush'); if (!h) return;
      let at = null; if (p.k === 'raid') at = freeNear(S.map, S.W, S.H, 2, (y === undefined ? noise(S, 3, 9) < 0.5 : y < S.H / 2) ? 3 : S.H - 4, (a, b) => a < WX - 2);
      else { let bd = 1e9; for (const q of ambushSpots(S, side)) { const d = x === undefined ? -spotValue(S, side, q) : (q.x - x) * (q.x - x) + (q.y - y) * (q.y - y); if (d < bd) { bd = d; at = q; } } }
      if (!at) at = freeNear(S.map, S.W, S.H, side === 0 ? 2 : S.W - 3, 2);
      appear(S, h, at.x, at.y); addMod(h, 'atk', C.HID_ATK, now + 8 * SEC); addMod(h, 'spd', 0.3, now + 4 * SEC);
      for (const t of U) if (t.on && t.side !== side && dist(t, h) < 6) t.mor -= 7;
    } else if (p.k === 'boats') me.boats = now + C.BOATS_S * SEC;
    else if (p.k === 'drum') { const mine = U.filter(u => u.on && u.side === side); for (const u of mine) { u.br = 100; u.mor = Math.min(100, u.mor + C.DRUM_MOR); u.ult = Math.min(100, u.ult + C.DRUM_ULT); } for (const t of U) if (t.on && t.side !== side && mine.some(u => dist(u, t) < 4)) t.br = Math.max(0, t.br - C.DRUM_BR); }
    else if (p.k === 'cut') { me.cut = now + C.CUT_S * SEC; for (const u of U) if (u.side !== side && u.back) { u.back += C.CUT_DELAY * SEC; u.cutb = 1; } }
    else if (p.k === 'tunnel' || p.k === 'traitor') { const g = S.gates.findIndex(q => q.k === (p.k === 'tunnel' ? 'tunnel' : 'gate')); if (g < 0) return; S.signs.push({ k: p.k, g, x: S.gates[g].x + 1, y: S.gates[g].y, at: now + C.SIGN * SEC, side }); }      // dust in the street, a lantern on the gate: both sides see it
    else if (p.k === 'trap') { let g = null, bv = -1; for (const q of S.gates) if (q.hp <= 0 && !q.ram) { const v = (q.k === 'gate' ? 2 : 1) + U.reduce((a, u) => a + (u.on && u.side === 0 && u.x > WX ? 1 : 0) - (u.on && u.side === 0 && dist(u, q) < 1.5 ? 0.5 : 0), 0); if (v > bv) { bv = v; g = q; } } if (!g) return; wayShut(S, X, g, C.TRAP_HP, 1); }
    else if (p.k === 'oil') { let g = null, bv = 0; for (const q of S.gates) { const n = U.reduce((a, u) => a + (u.on && u.side === 0 && dist(u, q) < 2.6 ? 1 : 0), 0); if (n > bv) { bv = n; g = q; } } if (!g && x === undefined) return; const by = U.filter(u => u.side === 1).sort((a, b) => b.int - a.int || a.id - b.id)[0], c = x === undefined ? { x: g.x - 0.6, y: g.y } : { x, y }; S.zones.push({ id: S.zid++, k: 'fire', x: c.x, y: c.y, r: 2.3, until: now + 11 * SEC, side: 1, by: by.id, c: C.OIL, def: 0, gen: 0 }); }
    else return;
    p.at = now || 1; X.out.push({ e: 'plan', side, k: p.k });
  }
  function spotValue(S, side, q) { let v = 0; for (const t of S.units) if (t.on && t.side !== side) { const dx = t.x - q.x, dy = t.y - q.y, d = Math.sqrt(dx * dx + dy * dy); if (d < 7) v += (1 - d / 9) * (SOFTR[t.role] ? 1.5 : 1) * (t.busy > S.tick - 20 ? 1.3 : 1) * ((q.x - t.x) * t.fx + (q.y - t.y) * t.fy < 0 ? 1.25 : 1); } return v; }

  // 退兵 / 突围: a side leaves in good order. It loses the battle, but keeps its men and its officers. Whoever is in a fight pays on the way out.
  const canLeave = (S, side) => !S.over && (S.first > 0 || S.tick > planTime(S)) && (S.kind !== 'siege' || side === 0 || S.gates.some(g => g.lost));
  function leave(S, X, side) {
    if (!canLeave(S, side)) return; S.side[side].left = 1;
    for (const u of S.units) if (u.on && u.side === side && S.units.some(t => t.on && t.side !== side && dist(t, u) < 2)) u.T = Math.max(1, u.T - u.T0 * 0.05);
    finish(S, 1 - side, 'left', X.out);
  }

  // ================================================================ ways into a city ==
  const inCity = u => u.x > WX + 0.4;
  function wayOpen(S, X, g) {
    const U = S.units, firstTime = !S.gates.some(q => q.lost); if (g.k === 'gate' && S.works.ram && !S.signs.some(q => q.k === 'traitor')) g.ram = 1;
    if (g.k === 'wall' && S.works.ladders) for (const u of U) if (u.on && u.side === 1 && dist(u, g) < 6) u.mor -= 14;                       // ladders everywhere: panic on the wall
    g.hp = 0; g.shut = 0; g.lost++; S.side[1].res -= C.RES_WAY[g.k === 'gate' ? 0 : 1] * (g.lost > 1 ? 0.6 : 1); X.out.push({ e: 'gate', k: g.k, x: g.x, y: g.y });
    if (!firstTime) return;
    // the wall is lost: the line gets shorter, the men catch breath, the townsmen stand up and block the streets
    for (const u of U) if (u.on && u.side === 1 && inCity(u)) u.br = Math.min(100, u.br + C.BREACH_BR);
    const m = U.find(u => u.wait === 'militia'); if (m) appear(S, m, 18, S.H >> 1);
    for (const p of [[17.5, S.H >> 1], [21, S.H >> 1]]) S.zones.push({ id: S.zid++, k: 'fort', x: p[0], y: p[1], r: 1.5, until: 1e9, side: 1, by: m ? m.id : 0, c: 0, def: C.BARR * (S.city ? S.city.houses : 2), gen: 0 });
    for (const i of [4, 5]) if (S.points[i].k !== 'ash') S.points[i].own = -1;    // drum tower and granary belong to nobody until somebody takes them
    X.out.push({ e: 'breach' });
  }
  function wayShut(S, X, g, f, trap) {
    g.hp = Math.round(g.hp0 * f); g.shut = 0; const q = trap ? 0.3 : 1; S.side[0].res -= C.RES_SHUT[0] * q; S.side[1].res = Math.min(100, S.side[1].res + C.RES_SHUT[1] * q);
    X.out.push({ e: 'shut', k: g.k, x: g.x, y: g.y, trap: trap ? 1 : 0, inside: S.units.filter(u => u.on && u.side === 0 && inCity(u)).length });
  }
  function ways(S, X, now) {
    const U = S.units, near = (g, side, r) => { let n = 0; for (const u of U) if (u.on && u.side === side && dist(g, u) < r) n++; return n; };
    for (const q of S.signs.slice()) if (now >= q.at) {             // a tunnel or a traitor: foiled if a defender stands at the place
      S.signs.splice(S.signs.indexOf(q), 1); const g = S.gates[q.g];
      if (near(q, 1, 1.9)) { S.side[0].res -= 5; X.out.push({ e: 'foiled', k: q.k }); } else if (g.hp > 0) { wayOpen(S, X, g); S.side[1].res -= C.BETRAY; for (const u of U) if (u.on) { if (u.side === 1 && dist(u, q) < 7) { u.mor -= 12; u.ult = Math.max(0, u.ult - 15); } else if (u.side === 0 && dist(u, q) < 7) { u.mor = Math.min(100, u.mor + 10); u.br = 100; } } }      // they are in the city!
    }
    let open = 0;
    for (const g of S.gates) {
      if (g.hp > 0) continue;
      const a = near({ x: g.x, y: g.y }, 0, 2.0), d = U.filter(u => u.on && u.side === 1 && u.ord.t === 'shut' && S.gates[u.ord.g] === g && dist({ x: g.x + 1, y: g.y }, u) < 1.3).length;
      if (g.ram) { open++; continue; }                         // splintered by a ram: this gate cannot be shut again in this battle
      if (d && !a) { g.shut += C.SHUT * (1 + 0.6 * (d - 1)); if (g.shut >= 100) { wayShut(S, X, g, g.k === 'tunnel' ? 1 : C.SHUT_HP); continue; } } else g.shut = Math.max(0, g.shut - 6);
      open++;
    }
    const inside = U.filter(u => u.on && u.side === 0 && inCity(u));
    S.trap = !open && inside.length ? 1 : 0;
    if (!open && now > (C.OUT_AT + 25 * ((S.works.ram ? 1 : 0) + (S.works.ladders ? 1 : 0) + (S.works.engine ? 1 : 0))) * SEC) S.side[0].res -= C.OUT_RES * (0.8 + 0.1 * S.city.wall);               // in front of a closed wall time works for the city ...
    if (open) S.side[1].res -= C.IN_RES * (1.2 - 0.1 * S.city.houses) * (S.works.exit ? C.EXIT : 1) * Math.min(3, inside.length);            // ... in the streets it works for the attacker. Smoke over the roofs: as long as the enemy walks the streets and the way stands open, the city loses heart
    if (S.trap) for (const u of inside) { u.mor -= C.CUT_MOR; u.br = Math.max(0, u.br - C.CUT_BR); }      // 关门打狗: nobody comes in, nobody gets out
    const keep = S.points[0], ph = inside.some(u => dist(u, keep) < 3.4) ? 3 : open || inside.length ? 2 : S.gates.some(g => g.hp < g.hp0 && g.hp > 0) && (S.ph || near(S.gates[0], 0, 3) + near(S.gates[1], 0, 3) + near(S.gates[2], 0, 3)) ? 1 : S.ph > 1 ? 1 : S.ph;
    if (ph !== S.ph) { X.out.push({ e: 'phase', from: S.ph, to: ph }); S.ph = ph; }
  }
  function second(S, X, V, now, K) {
    const U = S.units;
    for (const z of S.zones) {
      for (const t of U) {
        if (!t.on || dist(z, t) > z.r + 0.35) continue;
        if (z.k === 'fire') {
          const s = U[z.by]; let k = (ARMS[t.arm].fire || 1) * (S.wet ? 0.5 : 1) * (terrAt(S, t.x, t.y) === T.River ? 0.3 : 1) * (t.side === z.side ? 0.5 : 1);
          for (const e of passive(t)) if (e[0] === 'fireproof') k *= 1 - e[1];
          X.hits.push({ s: z.by, t: t.id, d: z.c * (C.SCH_SELF * s.f0 + C.SCH_FOE * t.T0) * s.sp / t.sr * k });
        } else if (t.side === z.side && z.c) X.heal.push([z.by, t.id, z.c * t.T0 * U[z.by].hp]);
      }
      if (z.k === 'fire' && z.gen < 2 && !S.wet && S.zones.length < 26 && ((now / SEC) | 0) % 2 === 0) {     // fire runs with the wind, only through forest
        const p = { x: z.x + S.wind.x * (z.r + 0.7), y: z.y + S.wind.y * (z.r + 0.7) };
        if (p.x >= 0 && p.y >= 0 && p.x < S.W && p.y < S.H && terrAt(S, p.x, p.y) === T.Forest && rnd(S) < 0.45 && !S.zones.some(o => o.k === 'fire' && dist(o, p) < 1)) S.zones.push({ id: S.zid++, k: 'fire', x: p.x, y: p.y, r: 1.0, until: now + 50, side: z.side, by: z.by, c: z.c * 0.8, def: 0, gen: z.gen + 1 });
      }
    }
    if (S.zones.length) S.zones = S.zones.filter(z => z.until > now);
    for (const u of U) {
      if (!u.on) continue;
      const v = V[u.id], s = S.side[u.side], o = S.side[1 - u.side];
      if (u.bn.length) { for (const b of u.bn) X.hits.push({ s: b[2], t: u.id, d: b[1] * u.T0 }); u.bn = u.bn.filter(b => b[0] > now); }
      if (v.regen) X.heal.push([u.id, u.id, v.regen * u.T0]);
      let g = C.ULT_BASE * v.ult; if (s.res < o.res - C.BEHIND) g *= C.BEHIND_ULT; if (v.dec) g *= C.DEC_ULT; if (s.drum) g *= 1.2; g *= C.FEW_ULT[S.few];
      u.ult = Math.min(100, u.ult + g);
      if (now - u.busy < 15) u.br = Math.max(0, u.br - (ARMS[u.arm].r > 0 ? C.BR_SHOOT : C.BR_FIGHT) * (v.dec ? 0.8 : 1)); else u.br = Math.min(100, u.br + C.BR_REST);
      const base = u.mor0 * (0.45 + 0.55 * u.T / u.T0); if (u.mor < base) u.mor = Math.min(base, u.mor + 0.35 + v.reg);
    }
    for (const g of S.gates) if (g.hp > 0 && g.k !== 'tunnel') {               // arrow towers, and stones from the men who hold this piece of the wall
      let e = null, bd = 3.6, man = 0; for (const t of U) if (t.on) { const d = dist(t, g); if (t.side === 0) { if (t.x < g.x && d < bd) { bd = d; e = t; } } else if (t.x > g.x - 0.5 && d < 2.4) man++; }
      if (e) X.hits.push({ s: -1, t: e.id, d: e.T0 * (0.0055 * C.TOWER * (0.2 + 0.25 * S.city.wall + 0.15 * S.city.smithy) * (S.works.engine ? 0.6 : 1) + (bd < 1.7 ? C.STONE * Math.min(2, man) : 0)) * 120 / e.dp });
    }
    if (S.kind === 'siege') ways(S, X, now);
    points(S, X, now, K);
  }
  function pickHot(S, c) {
    return c[(rnd(S) * c.length) | 0];
  }
  function points(S, X, now, K) {
    {                                                            // the drums: one place becomes the decisive ground, seen by both sides beforehand
      const sg = S.kind === 'siege', okp = i => !sg || (i > 1 && S.points[i].k !== 'ash' && (i < 4 ? S.ph < 2 : S.ph > 1));      // in a siege: before the wall while it stands, inside the city after it fell
      if (S.hot >= 0 && !okp(S.hot)) { S.hot = -1; S.hotAt = now - C.HOT_S * SEC; } if (S.hotNext >= 0 && !okp(S.hotNext)) S.hotNext = -1;
      if (S.hotNext < 0 && now >= (S.hotAt ? 0 : K.dec * (sg ? C.HOT_AT_SG : C.HOT_AT) - C.HOT_WARN) * SEC && (!S.hotAt || now >= S.hotAt + (C.HOT_S - C.HOT_WARN) * SEC)) {
        const c = []; for (let i = 0; i < S.points.length; i++) if (i !== S.hot && okp(i)) c.push(i); if (!c.length && S.hot >= 0) c.push(S.hot); if (c.length) { S.hotNext = pickHot(S, c); S.hotAt = now + C.HOT_WARN * SEC; X.out.push({ e: 'drums', pt: S.hotNext, at: S.hotAt }); }
      }
      if (S.hotNext >= 0 && now >= S.hotAt) { S.hot = S.hotNext; S.hotNext = -1; X.out.push({ e: 'hot', pt: S.hot }); }
    }
    const held = [0, 0], over = S.dec ? (now - S.dec) / SEC : 0, k = over > 0 ? 1.5 + over / 60 : 1; S.side[0].drum = S.side[1].drum = 0;
    for (const p of S.points) {
      if (p.k === 'ash') continue;
      const n = [0, 0], home = p.k === 'keep' || p.k === 'camp';
      for (const u of S.units) if (u.on && dist(p, u) <= p.r + 0.3) { let w = 1; for (const e of passive(u)) if (e[0] === 'cap') w += e[1]; n[u.side] += w; }
      const lead = n[0] > 0 && n[1] === 0 ? 0 : n[1] > 0 && n[0] === 0 ? 1 : home ? -1 : n[0] > n[1] + 0.9 ? 0 : n[1] > n[0] + 0.9 ? 1 : -1;
      if (lead >= 0 && lead !== p.own) {
        p.pr += (p.k === 'keep' ? 9 : p.k === 'camp' ? 12 : 20) * Math.min(2, n[lead]);
        if (p.pr >= 100) {
          p.pr = 0; const was = p.own; p.own = lead; X.out.push({ e: 'point', k: p.k, side: lead });
          for (const u of S.units) if (u.on && u.side === lead && dist(p, u) <= p.r + 0.3) { u.ult = Math.min(100, u.ult + 6); u.caps++; }
          if (p.k === 'keep') S.side[1].res = 0; else if (p.k === 'camp') { S.side[0].res -= C.RES_CAMP; p.k = 'ash'; p.own = -1; X.out.push({ e: 'camp' }); continue; } else if (was >= 0) S.side[was].res -= 3;
        }
      } else if (p.pr > 0) p.pr = Math.max(0, p.pr - (lead === p.own ? 25 : 5));
      if (home || p.own < 0) continue;
      held[p.own]++; S.side[p.own].pt++; if (p === S.points[S.hot]) { const q = (1 + over / 90) * (S.kind === 'siege' ? C.HOT_SG[S.ph > 1 ? 1 : 0] : S.kind === 'field' ? C.HOT_F : 1); S.side[1 - p.own].res -= C.HOT * q; const top = Math.min(C.HOT_MAX, S.side[p.own].max); if (S.side[p.own].res < top) S.side[p.own].res = Math.min(top, S.side[p.own].res + C.HOT * q * C.HOT_BACK); } if (p.k === 'drum') S.side[p.own].drum = 1;
      for (const u of S.units) if (u.on && u.side === p.own && dist(p, u) <= 2.6) { if (p.k === 'depot' || p.k === 'market' || p.k === 'granary') { X.heal.push([u.id, u.id, u.T0 * 0.005]); u.br = Math.min(100, u.br + 1); } if (p.k === 'hill') addMod(u, 'atk', 0.08, now + 12); }
    }
    S.side[0].held = held[0]; S.side[1].held = held[1];
    const d = S.kind === 'siege' ? (held[0] - held[1]) * 0.35 : held[0] - held[1]; if (d > 0) S.side[1].res -= C.RES_POINT * d * k; else if (d < 0) S.side[0].res += C.RES_POINT * d * k;
    if (over > 0) { if (S.kind === 'siege') S.side[0].res -= 0.10 * k; else { S.side[0].res -= 0.12 * k; S.side[1].res -= 0.12 * k; } }     // food runs low
  }

  // ================================================================ computer player ==
  // The same rules and the same knowledge as the player. Difficulty = how often it thinks, how well it chooses, whether it steps
  // out of marked areas, how patiently it uses ultimates. Never more troops or damage. 'naive' is a test player, a beginner:
  // attacks the nearest enemy, throws every ability at it as soon as it is ready, ignores points and marked areas.
  const DIFF = {                        // rest: lets tired units catch breath; flank: goes around; plan: how well it times the sealed plan (0 = as soon as possible); far: how far it looks for a new task
    naive: { every: 20, naive: 1, react: 0, group: 0, focus: 0, dodge: 0, thr: 0.3, ult: 0.3, points: 0, rest: 0, flank: 0, plan: 0, far: 99 },
    easy: { every: 25, react: 0, group: 0, focus: 0.3, dodge: 0.1, thr: 0.7, ult: 0.8, points: 0.5, rest: 0, flank: 0, plan: 0, far: 99, soft: 1 },
    normal: { every: 13, react: 4, group: 1, focus: 0.3, dodge: 0.5, thr: 0.75, ult: 1.0, points: 1.1, rest: 0.6, flank: 0.5, plan: 0.6, far: 99 },
    self: { every: 5, react: 4, group: 0, focus: 0.3, dodge: 0.7, thr: 0.7, ult: 1.0, points: 1.0, rest: 0, flank: 0, plan: 0, far: 8 },       // own initiative of a player's officers: reflexes and the nearest task, no plan of the whole
    hard: { every: 7, react: 2, group: 1, focus: 0.15, dodge: 0.95, thr: 0.6, ult: 1.0, points: 2, rest: 1, flank: 1, plan: 1, far: 99 },
  };
  const CARE = Object.assign({}, DIFF.self, { rest: 1 });           // stance 'care': falls back by himself when his men are spent (the player's standing order)
  const SOFT = { str: 1, ste: 1, mar: 1 }, PAR = [1.0, 1.0, 0.95, 2.1, 0.55];      // PAR: a use should be worth about this much
  function noise(S, a, b) { let h = Math.imul(S.seed ^ (S.tick * 31 + a * 131 + b * 977), 0x9E3779B1); h ^= h >>> 15; h = Math.imul(h, 0x85EBCA6B); return ((h ^ (h >>> 13)) >>> 0) / 4294967296; }   // does not touch S.rng
  function fxValue(S, u, t, fx, foe) {
    let v = 0; const now = S.tick, left = t.T / t.T0, st = t.st;
    if (foe) {
      for (const e of fx) switch (e[0]) {
        case 'dmg': { const o = e[3] || {}; let k = 1; if (o.low && left < 0.4) k += o.low; if (o.expo && st.expo > now) k += o.expo; if (o.pin && st.pin > now) k += o.pin; v += e[1] * 10 * k * (e[2] === 's' ? u.sp / t.sr : u.ap / t.dp * armK[u.arm][t.arm]); break; }
        case 'stun': case 'conf': v += e[1] * (st.steady > now ? 0.08 : 0.42) * (t.cast ? 2 : 1); break;
        case 'pin': v += e[1] * 0.2; break; case 'sil': v += e[1] * 0.14 * (t.ult > 85 ? 1.8 : 1); break;
        case 'taunt': v += e[1] * 0.18; break; case 'expo': v += st.expo > now ? 0.05 : 0.22; break;
        case 'slow': v += e[1] * e[2] * 0.12; break; case 'weak': case 'soft': v += e[1] * e[2] * 0.35; break;
        case 'shake': v += e[1] * 0.035 * (t.mor < 35 ? 1.8 : 1); break; case 'burn': v += e[1] * e[2] * 9; break; case 'push': case 'pull': v += 0.1; break;
      }
      return v * (t.lead ? 1.15 : 1) * (SOFT[t.role] ? 1.15 : 1) * (left < 0.45 ? 1.25 : 1);
    }
    const fights = !!nearest(S, t, ARMS[t.arm].r > 0 ? 4.5 : 2.4);
    for (const e of fx) switch (e[0]) {
      case 'heal': v += Math.min(e[1] * u.hp, 1 - left) * 13; break;
      case 'shield': v += e[1] * 9 * (fights ? 1 : 0.2); break;
      case 'atk': case 'def': v += e[1] * e[2] * 0.40 * (fights ? 1 : 0.15); break;
      case 'spd': v += e[1] * e[2] * 0.10; break; case 'mor': v += e[1] * 0.03 * (t.mor < 40 ? 1.8 : t.mor > 80 ? 0.3 : 1); break;
      case 'clean': v += st.stun > now || st.conf > now ? 0.9 : st.pin > now || t.bn.length ? 0.35 : 0; break;
      case 'free': v += fights ? 0.2 : 0; break; case 'cdr': v += e[1] * 0.07; break; case 'ult': v += t === u ? 0 : e[1] * 0.03; break;
    }
    return v;
  }
  function abValue(S, u, slot, x, y, t) {
    const a = abil(u, slot), U = S.units; let v = 0;
    if (a.sh === 'strike') v += fxValue(S, u, t, a.foe, true);
    else if (a.sh === 'ally') { v += fxValue(S, u, t, a.ally, false); if (a.near) for (const o of U) if (o.on && o.side !== u.side && dist(o, t) < 2.8) v += fxValue(S, u, o, a.near, true); }
    else {
      if (a.foe) { let n = 0; for (const o of inShape(S, u, a, slot, x, y, 1 - u.side)) { if (a.sh === 'dash' && !a.thru && n >= (slot === 3 ? 3 : 1)) break; n++; v += fxValue(S, u, o, a.foe, true); } }
      if (a.sh === 'team') for (const o of inShape(S, u, a, slot, x, y, u.side)) v += fxValue(S, u, o, a.ally, false);
      if (a.near) for (const o of U) if (o.on && o.side !== u.side && dist(o, u) < 2.6) v += fxValue(S, u, o, a.near, true);
    }
    if (a.team && a.sh === 'dash') for (const o of U) if (o.on && o.side === u.side && dist(o, u) < a.team) v += fxValue(S, u, o, a.ally, false);
    if (a.self) v += fxValue(S, u, u, a.self, false);
    if (a.zone) {
      const z = a.zone, p = { x, y };
      for (const o of U) {
        if (!o.on || !(z.line ? inShape(S, u, a, slot, x, y, o.side).indexOf(o) >= 0 : dist(o, p) < a.R + 0.3)) continue;
        if (z.k === 'fire') v += (o.side !== u.side ? 1 : -0.7) * z.c * z.s * 5.5 * u.sp / o.sr;
        else if (o.side === u.side) v += Math.min(z.c * z.s * u.hp, 1 - o.T / o.T0) * 10 + (z.def || 0) * z.s * 0.3 * (nearest(S, o, 2.2) ? 1 : 0.2);
      }
    }
    return v;
  }
  const same = (a, b) => a.t === b.t && a.tgt === b.tgt && a.pt === b.pt && a.g === b.g && (a.t !== 'move' || (!!b.man && Math.abs(a.x - b.x) + Math.abs(a.y - b.y) < 0.5));
  function aiThink(S, side, diff) {
    const D0 = DIFF[diff] || DIFF.normal, now = S.tick, out = [], mine = [], foes = [];
    for (const u of S.units) if (u.on) (u.side === side ? mine : foes).push(u);
    if (!mine.length || !foes.length) return out;
    const me = S.side[side], en = S.side[1 - side], dec = S.dec > 0, siege = S.kind === 'siege', cy = S.H >> 1;
    if (diff !== 'self') planThink(S, side, D0, mine, foes, out);
    const open = siege && S.gates.some(g => g.hp <= 0), keep = siege ? S.points[0] : null;
    const focus = {}, claimed = {}; for (const u of mine) if (u.ord.t === 'attack') focus[u.ord.tgt] = (focus[u.ord.tgt] || 0) + 1;
    const walkable = (x, y) => !blocked(S, side, Math.floor(x + 0.5), Math.floor(y + 0.5));
    for (const u of mine) {
      if (u.st.stun > now || u.st.conf > now || u.cast || u.dash) continue;
      let D = u.hand ? DIFF[u.hand] || D0 : D0; if (diff === 'self' && u.stance === 'care') D = CARE; if (u.tem) { const t = TEMPER[u.tem]; D = Object.assign({}, D, { thr: D.thr * t.thr, dodge: Math.min(1, D.dodge * t.dodge), rest: D.rest * t.rest }); }      // the temper of the officer colours what he does alone
      const AR = ARMS[u.arm], n0 = nearest(S, u, 30), dn = n0 ? dist(n0, u) : 99, far = D.far < 20 ? Math.max(D.far, dn < 90 ? dn + 0.4 : 0) : 99, soft = SOFT[u.role] || AR.r > 0, canMove = u.st.pin <= now;
      const goAway = (px, py, r) => { let dx = u.x - px, dy = u.y - py; const L = Math.sqrt(dx * dx + dy * dy); if (L < 0.05) { dx = side === 0 ? -1 : 1; dy = 0; } else { dx /= L; dy /= L; } const x = clamp(px + dx * r, 0.3, S.W - 1.3), y = clamp(py + dy * r, 0.3, S.H - 1.3); return walkable(x, y) ? { u: u.id, t: 'move', x, y, force: 1 } : null; };
      const quick = u.cd[5] <= now;
      // 1. step out of a marked area or out of the fire, then go on with the old order
      if (D.dodge && canMove && u.ord.t !== 'cast') {
        let go = null;
        for (const e of foes) if (e.cast && !go) {
          const a = abil(e, e.cast.slot); if (!a.foe || a.sh === 'strike' || a.sh === 'dash' || a.sh === 'cone' || (e.cast.slot !== 3 && dn < 2.4)) continue;
          if (inShape(S, e, a, e.cast.slot, e.cast.x, e.cast.y, side).indexOf(u) < 0 || noise({ seed: S.seed, tick: e.cast.at }, u.id, e.id) > D.dodge) continue;
          let need;
          if (a.sh === 'line') { const lx = e.cast.x - e.x, ly = e.cast.y - e.y, L = Math.sqrt(lx * lx + ly * ly) || 1, c = ((u.x - e.x) * ly - (u.y - e.y) * lx) / L, s = c >= 0 ? 1 : -1; need = (a.W || 0.9) * 0.5 + 0.7 - Math.abs(c); go = goAway(u.x - s * ly / L, u.y + s * lx / L, 2.6); }
          else { const p = a.sh === 'nova' ? e : e.cast; need = a.R + 0.5 - dist(p, u); go = goAway(p.x, p.y, a.R + 0.9); }
          const left = (e.cast.fire - now) / SEC, sp = AR.s * 0.9;                                                              // is there time to get out? at a sprint?
          if (go && need > sp * left) { if (quick && need < sp * (1 + C.QUICK) * Math.min(left, C.QUICK_S) + 0.15 && e.cast.slot === 3) go.quick = 1; else go = null; }
        }
        for (const z of S.zones) if (!go && z.k === 'fire' && z.until - now > 12 && dist(z, u) < z.r + 0.2 && noise({ seed: S.seed, tick: z.id }, u.id, 3) < D.dodge) go = goAway(z.x, z.y, z.r + 0.9);
        if (go) { out.push(go); if (u.ord.t !== 'hold' && u.ord.t !== 'move') out.push(Object.assign({}, u.ord, { u: u.id, q: 1 })); continue; }
      }
      // 2. abilities
      if (u.ord.t !== 'cast' && u.st.sil <= now) {
        let best = null, bv = 0;
        for (const slot of [3, 0, 1, 2, 4]) {
          if (!castable(S, u, slot)) continue;
          const a = abil(u, slot); let thr = PAR[slot] * (slot === 3 ? D.ult * (dec || me.res < 35 || u.mor < 25 ? 0.6 : 1) : D.thr), cx = 0, cy1 = 0, cv = -1, ct = null;
          if (D.naive) { if (dn < 5 && !a.back) { const t = a.sh === 'ally' ? u : n0; out.push({ u: u.id, t: 'cast', slot, x: t.x, y: t.y, tgt: a.sh === 'ally' || a.sh === 'strike' ? t.id : undefined }); best = 0; } if (best === 0) break; continue; }
          const reach = a.sh === 'strike' || a.sh === 'ally' || a.sh === 'circle' ? a.r + 1.0 : a.sh === 'cone' ? a.R + 0.3 : a.sh === 'line' ? a.R : a.sh === 'dash' ? a.R + 0.5 : 0;
          if (a.back) { if (n0 && dn < 2.2 && (soft || u.T < u.T0 * 0.5)) { cv = 1.1; cx = u.x; cy1 = u.y; } }
          else if (a.sh === 'self' || a.sh === 'team' || a.sh === 'nova') { cv = abValue(S, u, slot, u.x, u.y, u); cx = u.x; cy1 = u.y; if (a.sh === 'self' && dn > 3.2) cv *= 0.3; }
          else if (a.sh === 'ally' || a.friendly) { for (const t of mine) if (dist(t, u) <= reach) { const v = abValue(S, u, slot, t.x, t.y, t); if (v > cv) { cv = v; ct = a.friendly ? null : t; cx = t.x; cy1 = t.y; } } }
          else for (const t of foes) {
            const d = dist(t, u); if (d > reach) continue;
            if (a.sh === 'dash' && (!clear(S, side, u.x, u.y, t.x, t.y) || (soft && u.role !== 'mar' && d > 2))) continue;
            let x = t.x, y = t.y; if (a.sh === 'circle' && t.ord.t === 'move' && !D.naive) { x += t.fx * a.w * 0.5; y += t.fy * a.w * 0.5; }
            let v = abValue(S, u, slot, x, y, t); if (focus[t.id] && !D.naive) v *= 1.1; if (a.jump && soft) v *= 0.5;
            if (v > cv) { cv = v; ct = a.sh === 'strike' ? t : null; cx = x; cy1 = y; }
          }
          if (cv >= thr && cv / thr > bv) { bv = cv / thr; best = { u: u.id, t: 'cast', slot, x: cx, y: cy1 }; if (ct) best.tgt = ct.id; if (slot === 3) break; }
        }
        if (best === 0) continue;
        if (best) { out.push(best); continue; }
      }
      if (u.ord.t === 'cast') continue;
      if (siege && u.ord.t === 'torch') continue;
      if (u.ord.t === 'rest') { if (dn > 1.7 || breath(u) === 0) continue; }
      // 换气: a spent unit falls back while a fresher friend holds the line
      else if (D.rest && !D.naive && canMove && dn < 3 && u.T > u.T0 * 0.2 && noise(S, u.id, 11) < D.rest * 0.8 && (breath(u) === 0 || (en.boats > now && breath(u) < 2)) && !(siege && side === 1 && keep.pr > 0)) {
        const cover = mine.some(m => m !== u && breath(m) > 0 && m.ord.t !== 'rest' && dist(m, u) < 4.5), others = mine.filter(m => m.ord.t === 'rest').length;
        if (cover && others < Math.max(1, mine.length >> 1)) { let dx = u.x - n0.x, dy = u.y - n0.y; const L = Math.sqrt(dx * dx + dy * dy) || 1, hx = (side === 0 ? -1 : 1) * 0.6, r = 4.2; dx = dx / L + hx; dy = dy / L; const M = Math.sqrt(dx * dx + dy * dy) || 1, x = clamp(u.x + dx / M * r, 0.5, S.W - 1.5), y = clamp(u.y + dy / M * r, 0.5, S.H - 1.5); if (walkable(x, y)) { out.push({ u: u.id, t: 'rest', x, y, quick: quick && dn < 1.8 ? 1 : 0, force: 1 }); if (u.ord.t === 'attack' || u.ord.t === 'point' || u.ord.t === 'gate') out.push(Object.assign({}, u.ord, { u: u.id, q: 1 })); continue; } }
      }
      if (D.group && u.falls && me.res > 8 && !siege) {                                                                      // after a rally: wait for friends instead of running into the enemy one by one
        const home = side === 0 ? u.x < u.sx + 2.5 : u.x > u.sx - 2.5; let f = 0, e = 0; for (const m of mine) if (m !== u && dist(m, u) < 5) f++; for (const o of foes) if (dist(o, u) < 9) e++;
        if (home && dn > 3.6 && f + 1 < Math.min(e, mine.length) && S.side[side].res < 100 && S.units.some(o => o.side === side && !o.on && o.back)) { if (u.ord.t !== 'hold') out.push({ u: u.id, t: 'hold' }); continue; }
      }
      if (D.naive) {
        if (siege && side === 0 && !open) { if (!foes.some(e => !inCity(e) && dist(e, u) < 5)) { out.push({ u: u.id, t: 'gate', g: 0 }); continue; } }
        else if (siege && side === 0 && !foes.some(e => dist(e, u) < 3)) { out.push({ u: u.id, t: 'point', pt: 0 }); continue; }
        if (n0 && !(siege && side === 1 && dn > 4) && !(u.ord.t === 'attack' && u.ord.tgt === n0.id)) out.push({ u: u.id, t: 'attack', tgt: n0.id });
        continue;
      }
      // 3. where to go, whom to fight
      let nearF = 0, nearM = 0; for (const e of foes) if (dist(e, u) < 3.2) nearF++; for (const e of mine) if (e !== u && dist(e, u) < 3.6) nearM++;
      if (u.mor < 22 && u.T < u.T0 * 0.55 && nearF > nearM && me.res > 20 && !dec && canMove) { const x = clamp(u.x + (side === 0 ? -4 : 4), 0.5, S.W - 1.5), y = clamp(u.y + (u.y > cy ? -1 : 1), 0.5, S.H - 1.5); if (walkable(x, y)) { out.push({ u: u.id, t: 'move', x, y }); continue; } }   // a broken unit goes behind the line
      if (soft && n0 && dn < 2 && ARMS[n0.arm].r === 0 && ARMS[n0.arm].s <= AR.s * 1.12 && canMove && noise(S, u.id, 7) < 0.6 * D.dodge) { const go = goAway(n0.x, n0.y, dn + 2); if (go) { delete go.force; out.push(go); continue; } }   // archers and scholars keep their distance
      let best = null, bv = -1e9;
      const consider = (o, v) => { v += noise(S, u.id, (o.tgt || 0) + 5 * (o.pt || 0) + 9 * (o.g || 0) + (o.t === 'attack' ? 50 : 0)) * 0.1; const s = same(u.ord, o); if (s) v += 0.25; if (v > bv) { bv = v; best = s ? 0 : o; } };
      const uin = siege && inCity(u);
      for (const e of foes) {
        const d = dist(e, u); if (d > far && u.ord.tgt !== e.id) continue;
        if (siege) {
          const ein = inCity(e);
          if (side === 0 && ein !== uin && !open && AR.r === 0) continue;                                 // behind the wall
          if (side === 1 && !ein && uin && (AR.r > 0 ? d > AR.r + 0.6 : d > 1.6) && !(D.points > 1 && foes.length < 3 && !dec)) continue;      // stay behind the wall, archers shoot from it
        }
        const adv = u.ap / e.dp * armK[u.arm][e.arm] / (e.ap / u.dp * armK[e.arm][u.arm]), fl = D.flank && AR.r === 0 && focus[e.id] && !(u.ord.t === 'attack' && u.ord.tgt === e.id) && noise({ seed: S.seed, tick: 7 }, u.id, e.id) < D.flank ? 1 : 0;
        const o = { u: u.id, t: 'attack', tgt: e.id }; if (fl) o.fl = 1;
        consider(o, 1.0 + 0.45 * Math.min(1.6, adv) - d * 0.13 + D.focus * (0.28 * Math.min(2, focus[e.id] || 0) + (1 - e.T / e.T0) * 0.6 + (e.mor < 30 ? 0.3 : 0)) + (SOFT[e.role] ? 0.22 : 0) + (e.lead && !(D.soft && !dec) ? 0.12 : 0) + (D.rest ? (breath(e) === 0 ? 0.18 : breath(e) === 2 ? -0.05 : 0) : 0) + (e.st.expo > now ? 0.15 : 0) - (soft && AR.r === 0 ? 0.5 : 0));
      }
      if (siege) { if (siegeThink(S, u, side, D, { mine, foes, me, en, dec, open, keep, claimed, soft, AR, uin, consider, out, dn, far })) continue; }
      else for (let i = 0; i < S.points.length; i++) {
        const p = S.points[i], d = dist(p, u); if (d > far) continue; let foeN = 0; for (const e of foes) if (dist(e, p) < 2.5) foeN++;
        const guard = claimed[i] || mine.some(m => m !== u && dist(m, p) < 1.9);
        const hot = D.far > 20 && (i === S.hotNext || (i === S.hot && S.hotNext < 0)) ? 0.45 * D.points : 0;
        if (p.own !== side) consider({ u: u.id, t: 'point', pt: i }, 1.45 * D.points - d * 0.11 - foeN * 0.12 + (en.held > me.held ? 0.3 : 0) + (AR.b === 'cav' ? 0.1 : 0) - (guard ? 0.75 : 0) + hot * (guard ? 1.6 : 1));
        else if ((foeN && !guard) || hot) consider({ u: u.id, t: 'point', pt: i }, 1.2 - d * 0.1 + hot * 0.8 - (guard && !foeN ? 0.7 : 0));
      }
      if (soft && AR.r === 0 && !(best && best.t === 'point') && u.ord.t !== 'point') {                                        // unarmed heads stay behind the closest friend
        let f = null; for (const m of mine) if (m !== u && !SOFT[m.role] && (!f || dist(m, u) < dist(f, u))) f = m;
        if (f) { const x = clamp(f.x + (side === 0 ? -1.8 : 1.8), 0, S.W - 1), y = f.y; if (dist({ x, y }, u) > 1.4 && walkable(x, y)) { out.push({ u: u.id, t: 'move', x, y }); continue; } }
      }
      const o = best || u.ord; if (o.t === 'point') claimed[o.pt] = 1; if (o.t === 'gate' || o.t === 'shut') claimed['g' + o.g] = (claimed['g' + o.g] || 0) + 1;
      if (best) { if (best.t === 'attack') focus[best.tgt] = (focus[best.tgt] || 0) + 1; out.push(best); }
    }
    return out;
  }

  // where an officer is needed in a siege. Attackers: suburb, one way after the other, someone who keeps the way open, then the palace.
  // Defenders: hold the suburb while it is worth it, stand behind the way that gives in, close it again when few enemies stand there, burn the camp when it is empty.
  function siegeThink(S, u, side, D, X) {
    const { mine, foes, me, en, dec, open, keep, claimed, soft, AR, uin, consider, out, dn } = X, now = S.tick, cy = S.H >> 1, pts = D.points;
    const nearN = (L, p, r) => { let n = 0; for (const o of L) if (dist(o, p) < r) n++; return n; }, foot = AR.b !== 'cav';
    for (let i = 2; i < S.points.length; i++) {                      // smithy, market, drum tower
      const p = S.points[i]; if (p.k === 'ash') continue; const pin = p.x > WX, d = dist(p, u); if (d > X.far) continue;
      if (side === 0 && pin && !open && !uin) continue; const hot = X.far > 20 && (i === S.hotNext || (i === S.hot && S.hotNext < 0)) ? 0.45 * pts : 0;
      if (side === 1 && !pin && uin && (open || nearN(foes, p, 4) >= (hot ? mine.length - 1 : 2) || (hot && breath(u) === 0))) continue;
      const foeN = nearN(foes, p, 2.6), frN = nearN(mine, p, 2.6), guard = claimed[i] || mine.some(m => m !== u && dist(m, p) < 1.8);
      if (side === 1 && !pin && !uin) {                              // out in the suburb: hold it, burn it, or go home in time
        if (p.own === 1 && foeN > frN + 0 && d < 1.6 && !nearN(foes, u, 1.3) && D.plan && noise({ seed: S.seed, tick: 5 }, u.id, i) < 0.35 * D.plan) { out.push({ u: u.id, t: 'torch', pt: i }); return true; }
        consider({ u: u.id, t: 'point', pt: i }, 1.3 + hot - d * 0.08 - Math.max(0, foeN - frN) * 0.35 - (guard ? 0.4 : 0)); continue;
      }
      if (p.own !== side) consider({ u: u.id, t: 'point', pt: i }, (pin ? 1.15 : 1.05) * pts - d * (pin && hot ? 0.05 : 0.11) - foeN * (pin && hot ? 0.06 : 0.15) + (AR.b === 'cav' ? 0.15 : 0) - (guard ? 0.75 : 0) - (side === 0 && open && !pin ? 0.8 : 0) + hot * (guard ? 1.6 : 1) + (side === 0 && pin && hot ? C.AHOT : 0));
      else if ((foeN && !guard) || hot) consider({ u: u.id, t: 'point', pt: i }, 1.1 - d * 0.1 + hot * 0.8 - (guard && !foeN ? 0.7 : 0));
    }
    const camp = S.points[1];
    if (side === 0) {
      if (camp.k !== 'ash' && (camp.pr > 0 || nearN(foes, camp, 3))) consider({ u: u.id, t: 'point', pt: 1 }, 2.0 - dist(camp, u) * 0.13 - (claimed[1] ? 0.7 : 0));
      if (S.trap && uin) S.gates.forEach((g, i) => { if (g.k !== 'tunnel') consider({ u: u.id, t: 'gate', g: i }, 1.7 - dist(g, u) * 0.1); });
      if (!uin) S.gates.forEach((g, i) => {
        if (g.hp <= 0 || g.k === 'tunnel') return;
        let v = 1.32 - dist(g, u) * 0.06 + (1 - g.hp / g.hp0) * 0.8 - (AR.b === 'arc' ? 0.35 : 0) - (soft && AR.r === 0 ? 0.8 : 0) - 0.10 * Math.min(3, nearN(foes, { x: g.x + 1, y: g.y }, 2.2)) - (open ? 0.7 : 0) + (g.k === 'gate' ? (AR.siege ? 0.3 : 0) + (S.works.ram ? 0.10 : 0) : (foot ? 0.05 : -0.3) + (S.works.ladders ? 0.12 : 0));
        const at = mine.filter(m => m !== u && m.ord.t === 'gate').length, same = mine.some(m => m !== u && m.ord.t === 'gate' && m.ord.g === i); v += (same ? 0.12 : 0) - (at >= (mine.length >> 1) ? C.BATTER : 0);      // half of the army breaks the way, the others cover them; first the enemies outside
        consider({ u: u.id, t: 'gate', g: i }, v);
      });
      if (open && D.group && !dec && C.GATHER) {                      // not one after the other: gather before the open way, then go in together
        const g = S.gates.filter(q => q.hp <= 0).sort((a, b) => dist(a, u) - dist(b, u))[0], here = mine.filter(m => inCity(m) || dist(m, g) < 4.2).length, ins = foes.filter(e => dist(e, g) < 5.5).length;
        if (!uin && here < Math.min(mine.length, Math.max(ins, mine.length * C.GATHER)) && dist(g, u) < 5 && dn > 1.6) { const x = g.x - 1.7 - (u.id % 2), y = clamp(g.y + (u.id % 3 - 1) * 1.4, 1, S.H - 2); if (Math.abs(u.x - x) + Math.abs(u.y - y) > 0.8) out.push({ u: u.id, t: 'move', x, y, man: 1 }); return true; }
      }
      if (open) {
        // somebody has to stay at the open way, or the defenders shut it behind the army
        const ins = mine.filter(inCity), g = S.gates.find(q => q.hp <= 0 && (q.shut > 0 || nearN(mine, q, 2.1) === 0)) || null;
        if (g && D.plan > 0 && ins.length && !mine.some(m => m !== u && m.ord.t === 'hold' && dist(m, g) < 2)) { const others = foes.some(e => dist(e, g) < 7); if (others && dist(g, u) < 6 && (soft || g.shut > 0 || noise({ seed: S.seed, tick: now >> 6 }, u.id, 21) < 0.5 * D.plan)) { if (dist(g, u) > 0.7) out.push({ u: u.id, t: 'move', x: g.x + 0.4, y: g.y }); else if (u.ord.t !== 'hold') out.push({ u: u.id, t: 'hold' }); return true; } }
        if (u.ord.t === 'hold' && !soft && S.gates.some(q => q.hp <= 0 && dist(q, u) < 1.2) && !mine.some(m => m !== u && S.gates.some(q => q.hp <= 0 && dist(q, m) < 1.8)) && ins.length > 1 && dn > 1.6 && D.plan > 0.5) return true;      // stays on guard
        consider({ u: u.id, t: 'point', pt: 0 }, 1.45 - dist(keep, u) * 0.05 + (dec && en.res < 45 ? 0.5 : 0) + (nearN(foes, keep, 2.6) ? 0 : 0.5) - (soft ? 0.3 : 0));
      }
      return false;
    }
    // ---- defenders
    if (keep.pr > 0 || nearN(foes, keep, 2.4)) consider({ u: u.id, t: 'point', pt: 0 }, 2.2 - dist(keep, u) * 0.08);
    if (!uin) {                                                     // still outside: home before the gate is cut off
      const f = nearN(foes, u, 3.6), m = nearN(mine, u, 3.2);
      if ((f > m || u.T < u.T0 * 0.5 || breath(u) === 0) && !dec) { out.push({ u: u.id, t: 'move', x: WX + 2, y: cy, quick: dn < 2 && u.cd[5] <= now ? 1 : 0 }); return true; }
      if (camp.k !== 'ash' && !nearN(foes, camp, 4.5) && (u.wait === 'gone' || dist(camp, u) < 9)) consider({ u: u.id, t: 'point', pt: 1 }, 1.75 - dist(camp, u) * 0.03);
      return false;
    }
    const insideN = foes.filter(inCity).length;
    for (const q of S.signs) if (dist(q, u) < 7 && D.plan > 0.5 && !claimed['s' + q.g]) { claimed['s' + q.g] = 1; if (dist(q, u) > 0.8) out.push({ u: u.id, t: 'move', x: q.x, y: q.y }); else if (u.ord.t !== 'hold') out.push({ u: u.id, t: 'hold' }); return true; }      // dust in the street, a lantern on the gate: go and see
    let g1 = null, gv = -1;
    S.gates.forEach((g, i) => {
      const at = { x: g.x + 1, y: g.y }, d = dist(at, u), a = nearN(foes, g, 2.7), f = nearN(mine, at, 2.4) - (d < 2.4 ? 1 : 0);
      if (g.hp <= 0) { if (!g.ram && (D.plan > 0 || D.rest > 0) && AR.r === 0 && nearN(foes, g, 2.0) === 0 && (claimed['g' + i] || 0) < 2) consider({ u: u.id, t: 'shut', g: i }, 1.55 - d * 0.09 + Math.min(3, insideN) * 0.18 + g.shut / 200); return; }
      if (g.k === 'tunnel') return;
      const v = a * 0.45 + (a ? (1 - g.hp / g.hp0) * 1.2 : 0) - f * 0.35 - d * 0.05; if (v > gv) { gv = v; g1 = g; }
    });
    if (camp.k !== 'ash' && open === false && pts > 1 && AR.b === 'cav' && now > 400 && foes.length <= mine.length - 1 && !nearN(foes, camp, 6)) consider({ u: u.id, t: 'point', pt: 1 }, 1.3 - dist(camp, u) * 0.03);      // 出城劫营
    if (camp.k !== 'ash' && open && insideN >= foes.length - 1 && insideN && pts >= 1 && (u.role === 'rai' || AR.b === 'cav') && !nearN(foes, camp, 7) && !claimed[1]) consider({ u: u.id, t: 'point', pt: 1 }, 1.7 - dist(camp, u) * 0.03);
    if (g1 && gv > 0.1 && !insideN) consider({ u: u.id, t: 'move', x: AR.r > 0 ? g1.x + 2 : g1.x + 1, y: g1.y, man: 1 }, 1.0 + gv * 0.4);
    else if (!insideN) consider({ u: u.id, t: 'move', x: soft ? WX + 3 : WX + 2, y: cy + (u.id % 3 - 1) * 2, man: 1 }, 0.35);
    return false;
  }
  // when to open the sealed plan. A beginner opens it at once; a good player waits for the moment it is made for
  function planThink(S, side, D, mine, foes, out) {
    const me = S.side[side], en = S.side[1 - side], now = S.tick; if (!mine.length || !foes.length) return;
    me.plans.forEach((p, i) => {
      if (p.at || !planReady(S, side, i)) return;
      const late = now > KIND[S.kind].dec * SEC * 1.15 || me.res < 26, fight = mine.filter(u => now - u.busy < 12), n = fight.length; let go = false;
      if (!D.plan) go = p.k === 'cut' || p.k === 'tunnel' || p.k === 'traitor' ? true : p.k === 'trap' ? S.gates.some(g => g.hp <= 0) : n >= 1;
      else if (noise(S, 91, i) < 0.35 + 0.65 * D.plan) switch (p.k) {
        case 'ambush': { const q = ambushSpots(S, side), v = q.reduce((a, s) => Math.max(a, spotValue(S, side, s)), 0); go = v > (late ? 0.5 : S.few < 3 ? 1.1 : 1.6) && n >= Math.min(2, mine.length); break; }
        case 'boats': go = n >= Math.max(1, mine.length - 1) && mine.reduce((a, u) => a + breath(u), 0) >= mine.length * 0.8 && (me.res < 60 || late) && me.res > 8; break;
        case 'drum': { const tired = mine.reduce((a, u) => a + (100 - u.br), 0) / mine.length; go = n >= Math.min(2, mine.length) && (tired > 38 || (late && tired > 25)); break; }
        case 'cut': go = S.units.some(u => u.side !== side && u.back > now + 30) && (late || S.units.filter(u => u.side !== side && u.back > now).length >= Math.min(2, S.few - 1) || me.res < en.res); break;
        case 'tunnel': case 'traitor': { const g = S.gates.find(q => q.k === (p.k === 'tunnel' ? 'tunnel' : 'gate')); if (!g || g.hp <= 0) break; const at = { x: g.x + 1, y: g.y }; go = S.ph < 2 && !foes.some(e => dist(e, at) < (late ? 2.2 : 4)) && mine.some(m => !inCity(m) && dist(m, g) < 6); if (S.ph >= 2 && S.trap) go = true; break; }
        case 'trap': { const ins = foes.filter(inCity).length; go = S.gates.some(g => g.hp <= 0) && (ins >= 2 || (ins && (S.points[0].pr > 0 || late))); break; }
        case 'raid': { const c = S.points[1]; go = c.k !== 'ash' && !foes.some(e => dist(e, c) < 5) && (S.ph >= 1 || late); break; }
        case 'oil': go = S.gates.some(g => { let k = 0; for (const e of foes) if (dist(e, g) < 2.3) k++; return k >= (late ? 1 : 2); }); break;
      }
      if (go) out.push({ side, t: 'plan', i });
    });
    // 退兵 / 突围: a lost battle is left in time; men and officers are worth more than the last minute
    if (D.plan >= 0.6 && me.res < C.QUIT[0] && en.res > me.res + C.QUIT[1] && mine.length <= foes.length && canLeave(S, side) && me.plans.every(p => p.at) && me.boats < now) out.push({ side, t: 'leave' });
  }

  // ================================================================ whole battles ==
  const clone = S => JSON.parse(JSON.stringify(S));
  function run(S, max) { let n = max || 1e5; while (!S.over && n-- > 0) step(S); return S; }
  function result(S) {
    const w = S.over ? S.over.win : -1, fallen = [0, 1].map(s => { let a = 0; for (const u of S.units) if (u.side === s && u.wait !== 'ambush' && !(u.wait === 'militia')) a += u.T0 - u.T; return Math.min(1, a / S.side[s].T0); });
    return { win: w, why: S.over ? S.over.why : '', sec: S.tick / SEC, fallen, lost: fallen.map((f, s) => f * (1 - C.SURV[w === s ? 0 : 1])) };     // lost: after the wounded came back
  }
  // quick resolve: the same battle, n times with other dice, the computer leading both sides; the middle result counts
  function forecast(S, n) {
    let w = 0; const mine = [], theirs = [], runs = n || 9;
    for (let i = 0; i < runs; i++) { const R = clone(S); R.rng = (R.rng + i * 7919) | 0; for (const s of R.side) s.ctrl = 'ai'; run(R); const r = result(R); if (r.win === 0) w++; mine.push(r.lost[0]); theirs.push(r.lost[1]); }
    mine.sort((a, b) => a - b); theirs.sort((a, b) => a - b);
    return { win: w / runs, lossMine: mine[runs >> 1], lossTheirs: theirs[runs >> 1], n: runs };
  }
  // experience: thresholds 1-10 are those of SG.Progress today, 11-20 continue the same row
  const EXP = [0, 0]; for (let n = 2; n <= LEVELS.max; n++) EXP.push(EXP[n - 1] + 40 * n);
  const levelOf = xp => { let l = 1; while (l < LEVELS.max && xp >= EXP[l + 1]) l++; return l; };
  function xpFor(S) {
    const base = { skirmish: 45, field: 80, siege: 100 }[S.kind], pw = s => { let a = 0; for (const u of S.units) if (u.side === s) a += u.T0 * (u.ap + u.dp) * (1 + 0.1 * u.rk); return a; }, p = [pw(0), pw(1)];
    return S.units.filter(u => !u.wait).map(u => {
      const s = u.side, odds = clamp(p[1 - s] / p[s], 0.4, 1.6), work = S.units.reduce((a, o) => o.side === s ? a + deeds(o) : a, 0) || 1, share = clamp(deeds(u) / work * S.side[s].n, 0, 1.6);
      const best = S.units.reduce((a, o) => (o.side === s && !o.wait ? Math.max(a, o.lv) : a), 0), learn = best - u.lv >= 3 ? (u.pup ? 2 : 1.5) : 1;      // the young learn from the old, a pupil of the leader twice as fast
      const xp = Math.min(240, base * odds * (S.over && S.over.win === s ? 1 : 0.65) * (0.85 + 0.2 * share) * learn);
      return { id: u.id, xp: Math.round(xp), dep: u.dep ? Math.round(xp * 0.6) : 0 };
    });
  }
  // optional feats 战功: announced before the battle, never a punishment. true = done
  function feats(S, side) {
    const me = S.side[side], won = !!S.over && S.over.win === side, own = S.units.filter(u => u.side === side && !u.wait), lead = own.find(u => u.lead), k = KIND[S.kind];
    return { comeback: won && me.low >= 12, swift: won && S.tick < k.dec * SEC * 0.9, unbroken: won && !own.some(u => u.falls), standard: won && !!lead && !lead.falls, places: me.pt >= 60, routs: own.some(u => u.routs >= 3), sealed: won && me.plans.every(p => !p.at), spared: S.kind === 'siege' && won && S.side[1].burnt === 0 };
  }
  // after the battle: who is caught, wounded, marked for life. The same dice for the same battle; the game turns it into months and stories
  function aftermath(S) {
    const R = { rng: S.rng ^ 0x2545F491 }, out = [];
    for (const u of S.units) {
      if (u.wait) continue; const s = S.side[u.side], lost = S.over && S.over.win !== u.side, gone = !u.on && (u.falls > 1 || lost); if (!gone) continue;
      const p = lost ? clamp(0.06 + 0.13 * u.sur, 0, 0.6) * (s.left ? 0.25 : 1) * (S.kind === 'siege' && u.side === 1 && !s.left ? (S.works.exit ? 0.3 : 1.4) : 1) : 0, a = rnd(R), b = rnd(R), c = rnd(R), m = 1 + ((rnd(R) * 3) | 0), w = b < 0.25;
      out.push({ id: u.id, captured: a < p, months: w ? m : 0, scar: w && c < 0.25 ? SCARS[(rnd(R) * SCARS.length) | 0].k : '' });
    }
    return out;
  }
  const deeds = u => (u.dealt + 0.35 * u.taken + 1.2 * u.healed) / u.T0 + u.ctl / 100 + u.caps * 0.12 + u.routs * 0.15;

  // ================================================================ the clock: turns and real time ==
  // Nothing in here belongs to the battle state. Switching only changes WHEN step() is called.
  class Session {
    constructor(S, opt) {
      opt = opt || {};
      this.S = S; this.mode = opt.mode || 'turn'; this.side = opt.side || 0; this.speed = opt.speed || 1; this.playback = opt.playback || 2.5; this.listener = opt.on || null;
      this.draft = []; this.until = S.tick; this.acc = 0; this.log = []; this.stops = 0; this.lastStop = -99;
    }
    get paused() { return this.mode === 'turn' && this.S.tick >= this.until; }
    get turn() { return Math.floor(this.S.tick / C.TURN) + 1; }
    get part() { return (this.S.tick % C.TURN) / C.TURN; }              // how much of this turn is already played (after a switch or a stop)
    order(o) { this.draft.push(o); }                                    // real time: carried out at the next tick; turns: when "Go" is pressed
    undo() { return this.draft.pop(); }
    switchTo(mode) { if (mode !== this.mode) { this.mode = mode; this.until = this.S.tick; this.acc = 0; } }     // the state is not touched
    endTurn() { this.until = (Math.floor(this.S.tick / C.TURN) + 1) * C.TURN; }
    tick() {
      const o = this.draft; this.draft = []; if (o.length) this.log.push([this.S.tick, o]);                     // log + start state = replay
      const ev = step(this.S, o); if (this.listener) this.listener(ev);
      if (this.mode === 'turn') for (const e of ev) if (this.stopsFor(e)) { this.until = this.S.tick; this.stops++; this.lastStop = this.S.tick; break; }
      return ev;
    }
    // in turns the battle stops by itself only when a decision is worth more than the flow: an enemy ultimate that would hit
    // one of the player's units winds up, the own commander falls, a gate or the camp falls, the decisive hour begins
    stopsFor(e) {
      const S = this.S, U = S.units;
      if (e.e === 'ultstart') { const c = U[e.u].cast; return U[e.u].side !== this.side && !!c && (c.tgt >= 0 || previewShape(S, e.u, 3, c.x, c.y).some(i => U[i].side === this.side)); }
      if (S.tick - this.lastStop < 20) return false;
      return (e.e === 'rout' && e.lead && U[e.u].side === this.side) || e.e === 'gate' || e.e === 'shut' || e.e === 'drums' || e.e === 'camp' || e.e === 'decisive' || (e.e === 'plan' && e.side !== this.side);
    }
    // once per frame with the real milliseconds; returns how far the next tick has come (0..1) for smooth drawing
    frame(ms) {
      const per = 1000 / SEC / (this.mode === 'rt' ? this.speed : this.playback);
      this.acc = Math.min(this.acc + ms, 250);
      while (this.acc >= per && !this.S.over && !this.paused) { this.acc -= per; this.tick(); }
      if (this.paused || this.S.over) this.acc = 0;
      return this.acc / per;
    }
  }

  // ================================================================ the siege on the campaign map 围城 ==
  // A siege is no longer one battle but up to four months with one picture decision a month for each side.
  // Plain JSON like the battle. fight(kind, R, setup) plays a battle and returns { win: 0|1, lost: [share, share] }; without it a rough estimate is used.
  const Ring = (function () {
    const FLAG = 50, R0 = { MONTHS: 4, SALLY: 0.35, HELP: 2, HELP_FAR: 3 };
    // o: { seed, att: { men, gen, food }, def: { men, gen }, city: { wall, houses, smithy, market, academy, barracks, port }, order 0..100, ally: { men, near } | null, name: attacker's good name -2..2 }
    function start(o) {
      const c = Object.assign({ wall: 2, houses: 2, smithy: 2, market: 2, academy: 2, barracks: 2, port: 0 }, o.city);
      return { v: 1, seed: o.seed | 0, rng: (o.seed | 0) ^ 0x3C6EF372, month: 1, tight: 1, att: { men: o.att.men, m0: o.att.men, gen: o.att.gen || 5, food: o.att.food === undefined ? 3 : o.att.food }, def: { men: o.def.men, m0: o.def.men, gen: o.def.gen || 5, food: 2 + (c.market >= 3 ? 1 : 0) + (c.market >= 5 ? 1 : 0) },
        city: c, order: o.order === undefined ? 60 : o.order, ally: o.ally || null, name: o.name || 0, works: { ram: 0, ladders: 0, engine: 0, tunnel: 0, exit: 0 }, help: 0, hungry: 0, refused: 0, log: [], over: null };
    }
    const ratio = R => R.att.men / Math.max(1, R.def.men);
    // how near the city is to opening its gates, 0..100: the player sees it as a white flag that rises on its pole, with the reasons as small pictures
    const flag = R => clamp(R.hungry * 30 + (R.def.food === 0 ? 16 : 0) + (ratio(R) > 2 ? 24 : ratio(R) > 1.4 ? 14 : 0) + (50 - R.order) * 0.4 + R.name * 7 + (R.works.exit ? 8 : 0) - (R.help || (R.ally && R.tight < 3) ? 18 : 0), 0, 100);
    const works = R => ['ram', 'ladders', 'engine', 'tunnel'].filter(k => !R.works[k]);
    // what can be chosen this month (never more than five cards)
    function choices(R, side) {
      if (R.over) return [];
      if (side === 0) return ['build', R.tight < 3 ? 'tighten' : 'rest', 'storm', 'terms', 'leave'].filter(k => k !== 'build' || works(R).length);
      return ['hold', 'sally', R.ally && !R.help && R.tight < 3 ? 'call' : null, 'talk', 'out'].filter(Boolean);
    }
    const say = (R, e, x) => { R.log.push(Object.assign({ m: R.month, e }, x)); };
    // rough outcome when no real battle is played: share of battles measured in bench.js for these strengths
    function guess(kind, R, p) { const w = rnd(R) < p, big = 0.12 + rnd(R) * 0.16, small = 0.05 + rnd(R) * 0.09; void kind; return { win: w ? 0 : 1, lost: w ? [small, big] : [big, small] }; }
    const curve = (r, k) => { const x = Math.pow(r, k); return x / (1 + x); };
    // the battle that belongs to a decision, ready for create()
    function battle(R, kind) {
      const res = clamp(100 - 14 * R.hungry, 50, 100);
      if (kind === 'storm') return { kind: 'siege', city: R.city, works: Object.assign({}, R.works), res: [100, res], plans: R.works.tunnel ? ['tunnel'] : null };
      if (kind === 'sally') return { kind: 'skirmish', res: [100, res], weather: '' };
      if (kind === 'relief') return { kind: 'field', res: [clamp(100 - 5 * R.month, 80, 100), 100], men: [R.att.men, R.ally.men + 0.25 * R.def.men], defPlans: ['ambush'] };      // the garrison comes out in the besieger's back: the hidden force of the relief army
      return { kind: 'field', res: [100, res] };
    }
    function step(R, a, d, fight) {
      if (R.over) return R; const F = fight || ((kind, r, p) => guess(kind, r, p)), c0 = choices(R, 0), c1 = choices(R, 1); if (c0.indexOf(a) < 0) a = 'rest'; if (c1.indexOf(d) < 0) d = 'hold';
      const lose = r => { R.att.men = Math.max(0, R.att.men * (1 - r.lost[0])); R.def.men = Math.max(0, R.def.men * (1 - r.lost[1])); }, end = (win, why) => { R.over = { win, why, month: R.month }; say(R, 'over', { win, why }); };
      say(R, 'choose', { a, d });
      // 1. the defender's answer comes first: he knows his own gates
      if (d === 'sally') { const r = F('sally', R, curve(ratio(R), 0.8)); lose(r); say(R, 'sally', { win: r.win }); if (r.win === 1) { const w = ['tunnel', 'engine', 'ram', 'ladders'].find(k => R.works[k]); if (w) R.works[w] = 0; else R.att.food = Math.max(0, R.att.food - 1); R.tight = Math.max(1, R.tight - 1); R.order = Math.min(100, R.order + 8); if (a === 'build') a = 'rest'; } else R.order = Math.max(0, R.order - 5); }
      if (d === 'call') { R.help = R.ally.near ? R0.HELP : R0.HELP_FAR; say(R, 'call', { in: R.help }); }
      if (d === 'out') { const p = R.tight === 1 ? 0.15 : R.tight === 2 ? 0.45 : 0.7, r = R.works.exit ? { win: 1, lost: [0, 0.03] } : F('breakout', R, p); lose(r); return end(0, r.win === 1 ? 'left' : 'caught'), R; }
      if (d === 'talk') { if (R.def.men > R.att.men * 1.1 || (R.att.food <= 1 && rnd(R) < 0.6)) return end(1, 'treaty'), R; say(R, 'talk', {}); }
      // 2. the besieger
      if (a === 'build') { const w = R.want && !R.works[R.want] ? R.want : works(R)[0]; R.works[w] = 1; R.want = ''; say(R, 'work', { k: w }); }
      if (a === 'tighten') R.tight++;
      if (a === 'terms') { if (flag(R) >= FLAG && !(R.refused && rnd(R) < 0.3)) return end(0, 'terms'), R; R.refused = 1; say(R, 'refused', {}); }
      if (a === 'leave') return end(1, 'withdrawn'), R;
      if (a === 'storm') { const w = R.works, r = F('storm', R, curve(ratio(R) * (0.80 + 0.07 * (w.ram + w.ladders + w.engine + w.tunnel) + 0.10 * R.hungry) * (1.14 - 0.07 * R.city.wall), 2.6)); lose(r); say(R, 'storm', { win: r.win }); if (r.win === 0) return end(0, 'storm'), R; R.city.wall = Math.max(1, R.city.wall - 1); for (const k of ['ram', 'ladders']) w[k] = 0; if (ratio(R) < 0.8) return end(1, 'beaten'), R; }      // a breach stays: the next assault meets a weaker wall
      // 3. the relief army
      if (R.help && --R.help === 0) { const p = curve(R.att.men / (R.ally.men + R.def.men * 0.25), 2.2), r = F('relief', R, p); R.att.men *= 1 - r.lost[0]; R.ally.men *= 1 - r.lost[1]; say(R, 'relief', { win: r.win }); R.ally = null; if (r.win === 1) return end(1, 'relief'), R; R.order = Math.max(0, R.order - 12); }
      // 4. bread
      const sea = R.city.port > 0 && R.tight < 3;
      if (R.tight >= 2 && !sea) { if (R.def.food > 0) R.def.food--; else { R.hungry++; R.order = Math.max(0, R.order - 12); R.def.men *= 0.93; } }
      if (R.att.food > 0) R.att.food--; else { R.att.men *= 0.88; say(R, 'hunger', {}); }
      if (++R.month > R0.MONTHS + 1) return end(1, 'winter'), R;
      return R;
    }
    // a simple computer player for both chairs; it sees what a player sees
    function ai(R, side) {
      const r = ratio(R), f = flag(R), nw = 4 - works(R).length, x = noiseR(R, side);
      if (side === 0) {
        if (f >= FLAG) return 'terms';
        if (R.help === 1 && r * (1 + 0.1 * nw) < 1.3) return R.ally && R.att.men < (R.ally.men + R.def.men * 0.25) * 0.85 ? 'leave' : 'rest';
        if (r * (0.82 + 0.07 * nw + 0.1 * R.hungry) > 1.35 && (nw >= 1 || r > 1.8)) return 'storm';
        if (R.att.food === 0) return r * (0.82 + 0.07 * nw + 0.1 * R.hungry) > 1.05 ? 'storm' : 'leave';
        if (R.ally && !R.help && R.tight < 3 && x < 0.5) return 'tighten';
        if (R.tight < 2 && x < 0.6) return 'tighten';
        return works(R).length ? 'build' : 'tighten';
      }
      if (R.ally && !R.help && R.tight < 3) return 'call';
      if (R.hungry >= 2 && !R.help) return 'out';
      if (R.def.food === 0 && R.att.food <= 1 && x < 0.4) return 'talk';
      if (nw && !R.help && x < 0.25 + 0.15 * nw && r < 2) return 'sally';
      return 'hold';
    }
    function noiseR(R, side) { let h = Math.imul(R.seed ^ (R.month * 131 + side * 977), 0x9E3779B1); h ^= h >>> 15; h = Math.imul(h, 0x85EBCA6B); return ((h ^ (h >>> 13)) >>> 0) / 4294967296; }
    return { FLAG, start, choices, step, ai, flag, ratio, battle, MONTHS: R0.MONTHS };
  })();

  return { C, KIND, SEC, T, ARMS, FORMS, ROLE_MOD, FORM_DEFAULT, ROLES, TRAITS, SIG, KITS, TUNE, ROLE_TUNE, DEPUTY, LEVELS, TALENTS, DIFF, EXP, armK, create, step, aiThink, run, result, forecast, xpFor, feats, aftermath, Ring, levelOf, planReady, canLeave, ambushSpots, breath, inCity, WX, Session, hash, clone, kitOf, roleOf, kitFor, abil, castable, cdOf, duelOdds, duelOk, previewShape, inShape, reachOf, dist, genMap, rankAt, autoTal };
});
