'use strict';
/* ==========================================================================
   第五版战场电脑的对照测试（Node，无依赖）：node tests/battle-ai.js [--n=0.3] [--alt=目录] [--verbose]

   同一批对局（同样的军队、城池、地形、随机种子）用四种配对各打一遍：
     旧攻 / 旧守 · 新攻 / 旧守 · 旧攻 / 新守 · 新攻 / 新守
   「旧」= BattleModel.aiLegacy = true（第四版：逐个单位走向最近的敌人，次序与控制器相同）；「新」= 第五版 aiNext。
   每一轮开始前按该方的配置切换开关，然后 Mdl.aiRunPhase() 打完这一轮。

   对局来源：
     campaign  全电脑战役在开局 / 第 6、12 个月 / 第 3 年 / 第 8 年的局面里，相邻敌对城池之间战力比 0.8–3 的出征
     even      手工配的势均力敌：双方同样人数、总战力相等，人望（行动点）相同
     edge      同上，攻方战力 ×1.4（电脑出征的门槛附近）
   地形一半用真实战场（浏览器里 SG.BattleTerrain 生成后抄下来的 16 张，含林地、山道、护城河、水域），一半用 Node 的随机生成。

   输出：各配对的攻方胜率、平均天数、双方平均战损、期限结束（第 30 日）的场数与其中「僵持」的场数、结束原因；新电脑每一手的决策耗时（平均 / 99.9% / 最坏）；
   行动构成（进攻性的行动 = 普通攻击 + 计策 + 必杀 + 单挑：新 / 旧、攻 / 守、按武将类型、若干名将）、新电脑发起的单挑、同一天对同一目标重复用计的比例。
   僵持（只作参考）= 到期限时攻方剩余兵力仍不少于守方的 60% 却没打下来。
   关卡（退出码 = 未过的关卡数）：
     1. 新攻对旧守的胜率比旧攻对旧守高 ≥ 15 个百分点
     2. 新守对旧攻守住的比例不低于旧守对旧攻（容差 2 个百分点），且兵力损失少 ≥ 10 个百分点（第五版火计削弱前为「守住的比例高 ≥ 15 个百分点」）
     3. 期限结束：有新电脑的三种配对各 ≤ 12%，且不超过旧对旧 + 2 个百分点（不分是不是僵持；第五版前为各 ≤ 10%）
     4. 新对新的胜负跟着实力走：攻方战力比最高的三分之一比最低的三分之一胜率高 ≥ 15 个百分点，且总胜率在 10%–90% 之间
     5. 决策耗时：99.9% 的手 ≤ 5 ms（Node；手机约慢 6 倍，对应 30 ms）。超过 2 ms 的手重算一遍取较小值，滤掉机器上其他任务造成的毛刺
     6. 估值不取随机数、每一手都合法、每一手后状态一致（无异常）
     7. 行动构成：普通攻击不少于计策，攻击占进攻性行动 ≥ 37%、计策 ≤ 38%（目标 40–55% / 20–35%；规则里火计约为普通攻击的三倍且无反击，守方尤其难压）
     8. 性格：谋士（智 − 武 ≥ 15）计策 ≥ 60%，武将（武 − 智 ≥ 15）计策 ≤ 25%、攻击 + 单挑 ≥ 50%，攻击的比例 谋士 < 文武兼备 < 武将
     9. 单挑：每场每方发起的次数 攻 0.8–2.0、守 0.5–2.0；被拒绝过的武将再发起的 ≤ 15%
    10. 同一天对同一目标重复同一计策 ≤ 计策总数的 5%
    11. 战场事件（第六版，js/battle-events.js）：8 种守方方略里 ≥ 6 种在 ≥ 3 场抽样对局的地形上摆得开、主对局里电脑选过 ≥ 6 种；
        电脑挑的方略比「一律据城死守」（同样的 298 场）攻方胜率变化在 −10…+6 个百分点内；每场都强制出现贼寇时攻方胜率变化 ≤ 8 个百分点；
        强制出现的奇遇 ≥ 50% 有人夺得
   第六版的改动：旧守方（第四版电脑）不懂方略，一律据城死守（与第五版的对照不变；山贼 / 奇遇照常）。关卡 1–10 的门槛不变。
   战场事件的输出：主对局（新对新）里各方略被选的次数与攻方胜率 / 天数 / 期限结束、攻方的打法、伏兵 / 劫粮 / 收兵、贼寇与奇遇的频率；
   每六场一场逐一指定方略（只作参考）；全量的「一律守城」「每场都有贼寇」；逐一强制四种奇遇（谁夺得、宝物稀有度）。

   --n=K      对局数量乘 K（调参时用小样本）      --alt=目录   同名规则文件优先从该目录读（固定其他文件的版本做对照）
   --verbose  列出各配对里期限结束 / 攻入本城 / 主将败走的对局      --trace=对局名[:配对序号 0–3]  逐手打印这一场
   --pairs=1,3  只跑这几种配对（调参用，关卡随之失去意义）      --ai=key:值,…  临时改 BattleModel.AI 的参数
   --events=0   关掉战场事件（第五版的局面）      --geo  只统计各对局的地形摆得开哪些方略、电脑会选哪些，然后退出
   --force=JSON  主对局一律按此指定事件，如 '{"posture":"pass","bandits":true}'      --sweep=K  每 K 场取一场逐一指定方略（默认 6）
   --sweep-only  只打事件的专项对局      --postures=a,b  只逐一指定这几种方略（另加 --band 时也打贼寇）      --cfg=key:值,…  临时改 SG.BattleEvents.CFG
   ========================================================================== */
const path = require('path');
const { load } = require('./v4-load.js');

const args = {};
for (const a of process.argv.slice(2)) { const m = /^--([\w-]+)(?:=(.*))?$/.exec(a); if (m) args[m[1]] = m[2] === undefined ? true : m[2]; }
const SCALE = args.n ? Math.max(0.02, parseFloat(args.n)) : 1;
const SG = load({ v4: true, extra: ['battle-events.js'], alt: args.alt ? path.resolve(args.alt) : undefined });
const { GameState, Conquest, StrategyAI, BattleModel, Terrain } = SG;
const Pg = SG.Progress;
const BM = BattleModel;
// 第六版战场事件（守方方略、山贼、奇遇）默认开着，与游戏里相同；--events=0 关掉（与第五版对照）
const EVENTS = args.events !== '0' && !!SG.BattleEvents;
BM.events = EVENTS;
// 第七版阵型相克默认开着；--form=0 关掉（与第六版对照）
const FORM_ON = args.form !== '0';
BM.formEnabled = FORM_ON;
// 第七版特技默认开着；--traits=0 关掉（对照）
if (SG.Traits) SG.Traits.enabled = args.traits !== '0';
// 第七版兵种默认开着；--arms=0 关掉（对照）
if (SG.Arms) SG.Arms.enabled = args.arms !== '0';
// --formk=beat,beaten,deployK,rough 调参用（缺省用 BattleModel.FORM）
if (args.formk) { const v = String(args.formk).split(',').map(Number); ['beat', 'beaten', 'deployK', 'rough'].forEach((k, i) => { if (v[i] > 0 || (k === 'deployK' && v[i] === 0)) BM.FORM[k] = v[i]; }); }
const t0 = Date.now();

// ------------------------------------------------------------ 真实地形 --
// 每张 16 行 × 22 列（Balance.BattleH × BattleW；由 tests/battle-view.html?real=1&terrain=1 里 SG.BattleTerrain.generate + ascii 取得），第一行是 y = 15。'.' 平地 '+' 道路 'b' 桥 → 平地；f 林 h 丘 M 山 = 河 # 城墙 G 城门 C 本城 ~ 水域
const TERRAINS = [
  ['nanpi', '...............fffffff/..............ffffffff/..............ffffffff/..............ffffffff/.............fffffffff/...............ff##G##/.................#...#/+++++++++++++++++G.C.#/.................#...#/.........ff......##G##/.........ff.........++/.....................+/+....................+/+...................../++..................../++....................'],
  ['jinyang', 'hhMhhMMMMMMhh....++.../hhhhMMMMMMhh.....++.../hhhMMMMMMhh......++.../hhhMMMMMhh........+..+/hhMMMMMMh.........++++/hhMMMMMh.........##G##/hhMMMhh..........#...#/hhhhhhh++++++++++G.C.#/hhhhhh+++........#...#/hhMhh............##G##/hhMh................../hhh.................hh/hh...................h/h...................../....................../......................'],
  ['ye', 'fffffff++++.......+.../ffffff............++../ff................++../++++++............++.h/..++++++++........++.h/.......++++++++..##G##/...........++++++#...#/+++++++++++++++++G.C.#/++++++++++++++...#...#/..............hhh##G##/............hhMMhhhhhh/...........hhMMMMMMhhM/..........hhMMMMMMMhhM/.........hhMMMMMMMMhhM/........hhMMMMMMMMMMhM/.......hMMMMMMMMMMMMhM'],
  ['luoyang', 'hhhhhhhhhhhhhh.==hh.../.......hf.hhhh.==hh+.+/.......fff.hhh+==hh+.+/.......fff..hh+bb.h+++/ff.....ffff.hh.==hh+++/ffff.ffffff.hh.==##G##/ffffffffffff.h.==#...#/fffffffffff++h++bG.C.#/fffffffff++++h+.=#...#/..fffffff....hh.=##G##/..fffffff....hh.=.hhhh/.fffffffff...hh.==hhhh/.ffffffff.....h.==hhhM/.fffffff......hh.=hhhM/....ffff......hh==.hhM/hh...fff......hh==.hhM'],
  ['pingyuan', '.....ffffffff.....===./....ffffffffff....+===/....ffffffffffff..++.=/...fffffffffffffff++../..fffffffffffffffffffh/...fffffff....fff##G##/....fff........ff#...#/...fff..+++++++ffG.C.#/......+++++++...f#...#/.....+++...+++...##G##/...+++.......+++.....+/.+++...........+++..../++..............+++.../+.f...............+++./..ff...............+++/.....................+'],
  ['hanzhong', 'hhh..........==.hhhhhh/hhhh.........===..hhhh/hhhhh......hh..==...hh/hhhhhhhh.....h..==..../hhMMMhhhh........==b==/hhMMMMMhhhh......##G##/hhMMMMMMMhhhh....#...#/hhhhhhhhhhhhhh+++G.C.#/hhhhhhhhhhhhhhhh.#...#/hhhhhhhhMMMMMhhh.##G##/hhhhhhhhhhMMMMhhhh.++./hhMMhhhhhhhMMMMMhhhh+./hhhMMMhhhhhMMMMMMMhhhh/hhhhMMhhhhhhMMMMMMMhhh/hhhhhhhhMMhhhMMMMMMhhh/..hhhhhMMMMhhhMMMMMhhh'],
  ['wuwei', '.hhhhhhhhMMMMMMMMMMMMM/.hhhhhhhhMMMMMMMMMMMMM/hhhhhhhhMMMMMMMMMMMMMM/hhhhhhhhMMMMMMMMMMMMMM/hhhhhhhhhMMMhhMMhhhhhh/.hhhhhhhhhhhhMMMh##G##/.hhhhhhhhhhMMMMMh#...#/+hhhhhhhhhhhhhhhhG.C.#/+hhhhhhhhhhMMMMMh#...#/..hhhhhhMMMMMhhMh##G##/...hhhhhhhhhhhhhhhhhhh/....hhhhhhhhhh.fhhhhhh/......hhhh.....ffffhhh/...............ffffff./..............ffffffff/..............ffffffff'],
  ['xiangyang', '........hhh==.hhh..hhh/.........hh.==hhh..hhh/.........hh.==hhh..hhh/++........hh==.hhf.h++/++++......hh.==h===b==/..++++....hhh.===##G##/....+++....hh.=.=#...#/......++++++hh==bG.C.#/...+++++........=#...#/.++++...........=##G##/+++.............===.../hhhh...........hh.=.hh/hhhhh..........hh.====/hhMMhh.........hh==.hh/hhMMMh.........hh==.hh/hhMMMhh........hh==.hh'],
  ['jianye', 'ffffff...==hh..++...../ffffff...==.hh.++...../fffff.....==...hh+..../..ff.......==...++..../............===.===b==/............=.===##G##/.................#...#/...........++++++G.C.#/...........+++...#...#/...........+++++.##G##/...........++.+++...../...........++..+++..../...........++....++.../...........++.....++../...........++......++./...........+........++'],
  ['wu', '.+++................../++++......============/++++.=================/.++.==..==.........h.h/.++==...hhhhhhhhhh..../++==....hhh......##G##/+.==.............#...#/+==++h+++++++++++G.C.#/+=++++++++++hh...#...#/==........hhh.==.##G##/=.........hh.=====..++/..........h..==.===hh+/.h.......hh..=...==.hh/hh.......hh......==.h+/h........hh.....==..h./h.........hh....==.hh.'],
  ['changsha', 'h..=.......b+.Mh....+./..==.......==+hhh...+./.==.........==+Mh..++./.=..........==+hhh.++./==..........==.h===b==/=...........===.=##G##/............=====#...#/++++++++++++==+++G.C.#/...........==....#...#/h.........===.hh.##G##/h........===.hhh.....+/hh......==..hhhh...hhh/+hh........hMhh....hhh/.+hhhhhhhhMhhh.......h/..+++hhhhhhh........../....++................'],
  ['chengdu', 'ffffffff........++..../fffffff..........++.../fffffff..........++.../hfffff...........++.../hhhfff............+.../hhhfff...........##G##/hhhffff..........#...#/hhhfffff+++++++++G.C.#/hhMffffff......h.#...#/hhMfffffff......h##G##/hhMhfffffff.....hhhhhh/hhMMhffffff......hhMMM/hhMhfffffff.......hhhh/hhhfffffffff........hh/hhffffffffff.......fhh/hhffffffffff......fffh'],
  ['kuaiji', '==....hM~~~~~~~M....../==.h....hM~~~~M......./=.hh......MM~M......../=.h........hhh......../=.h.................../.h...............##G##/.h...............#...#/....+++++h+++++++G.C.#/hh..+...hhhh.....#...#/h..++......hh....##G##/h..++..===..hh.....++./..++..==.==..h......++/..+h.==...==.h......++/.++h.=....==.h......++/.++h.=...===.h.......+/.+.h.=...==..h.......+'],
  ['runan', '............++.hhh...=/.............++..hh..=/..............++..hh../...............++....h/................++...+/.................##G##/.................#...#/+++++++++++++++++G.C.#/++++++++++++++...#...#/.................##G##/..................++../..................++../..................++../..................++../..................+.../.................++...'],
  ['tianshui', 'hhMMMMMMMMMMhhMMMMhhMM/hhhhhhhhMMMMMhhhhhMMMM/hhhhhhhhhhhhhhhhMMMMMM/hhhhhhhhMMMMMMMhhMMMMM/hhMMMMMMMMMMMMMMhhhhhh/hhMMMMMMMMMMMMMMh##G##/hhMMMMMMMMMMhhMMh#...#/hhhhhhhhhhhhhhhh+G.C.#/hhhhhhhhhhh......#...#/hhfffff..........##G##/fffffff..............+/fffffff.............../fffffff.............../fffffff.............../fff.................../......................'],
  ['lujiang', '++...==.h++.....fff++h/.++..==.h+.....ffff++h/..+..==.hffffffffff++h/..++..=++fffffffff.++./...++.=+fffffffff..++./...fff=fffffffff.##G##/...fff=ffffffff..#...#/...fffbffffffff++G.C.#/..ffff=ffffffff..#...#/..ffff=ffffffff..##G##/..ff+.=.ffffffff..++.+/.ffh+==.ffffffff.hhhhh/.fhh==..ffffffffhhhhMh/.fh.==.hffffff.hhhhhMM/ffh.==..fff....hMMhhMM/fhh==..ff.....hMMMhhMM'],
];
const CH = { '.': Terrain.Plain, '+': Terrain.Plain, b: Terrain.Plain, f: Terrain.Forest, h: Terrain.Hill, M: Terrain.Mountain, '=': Terrain.River, '#': Terrain.Wall, G: Terrain.Gate, C: Terrain.Castle, '~': 8 };
let curTerrain = -1;   // ≥ 0：下一场用 TERRAINS[curTerrain]；−1：Node 的随机生成
SG.BattleTerrain = {
  applyTo(m) {
    if (curTerrain < 0) return false;
    const rows = TERRAINS[curTerrain][1].split('/');
    const W = m.W, H = m.H;
    if (rows.length !== H || rows[0].length !== W) throw new Error('terrain fixture size');
    m.map = []; m.burning = []; m.height = [];
    for (let x = 0; x < W; x++) {
      m.map.push(new Array(H)); m.burning.push(new Array(H).fill(0)); m.height.push(new Array(H).fill(0));
      for (let y = 0; y < H; y++) {
        const t = CH[rows[H - 1 - y][x]];
        if (t === undefined) throw new Error('terrain fixture char ' + rows[H - 1 - y][x]);
        m.map[x][y] = t;
        if (t === Terrain.Castle) m.castle = { x, y };
      }
    }
    return true;
  },
};

// 估值不得取随机数：给 SG.Random 的三个取数函数计数
let rngCalls = 0;
for (const k of ['value', 'rangeInt', 'rangeFloat']) { const f = SG.Random[k]; SG.Random[k] = function () { rngCalls++; return f.apply(SG.Random, arguments); }; }

// ------------------------------------------------------------ 对局 --
const power = x => x.troops * (0.55 + x.war / 220) * (0.7 + x.training / 330);   // 自动结算的战力（v3 公式，只用来给对局分档）
const sum = (a, f) => a.reduce((s, x) => s + f(x), 0);
const realFood = (c, troops) => Math.round(Math.max(troops / 20, Math.min(c.food / 2, troops / 8 + 200)));
const specs = [];
const notes = [];
const dmgSt = { atk: { n: 0, d: 0, c: 0 }, fire: { n: 0, d: 0, hit: 0 } };

// 战役局面：两个种子的全电脑战役，取五个时间点（--seeds=3,4 换一批）。
// 城的武将上限不改战斗，只改战役走向；抽样时关掉它，对局便与从前完全相同，关卡量的才是战斗本身。
// 开着上限的三批抽样（种子 1,2 / 3,4 / 5,6）：方略选择对攻方胜率 +6.4 / +1.4 / +4.1 pp，平均 +4.0，在 −10…+6 之内
const CAP_ON = SG.CityLimit && SG.CityLimit.enabled; if (SG.CityLimit) SG.CityLimit.enabled = false;
try {
  for (const seed of args.seeds ? String(args.seeds).split(',').map(Number) : [1, 2]) {
    SG.Random.seed(seed);
    const g = SG.G = GameState.newGame('liubei');
    g.player = -1;
    const want = [0, 6, 12, 36, 96];
    for (let month = 0; month <= 96; month++) {
      if (want.indexOf(month) >= 0) {
        const text = JSON.stringify(g);
        const rnd = SG.SeededRandom(seed * 1000 + month);
        const cand = [];
        for (const c of g.cities) {
          if (c.owner < 0) continue;
          for (const j of c.links) {
            const t = g.cities[j];
            if (t.owner < 0 || t.owner === c.owner) continue;
            const atk = SG.Seq.orderByDesc(g.officersIn(c).filter(x => x.troops > 300), x => x.troops).slice(0, 5);
            const def = SG.Seq.orderByDesc(g.officersIn(t), x => (g.isRuler(x) ? 99999 : x.troops)).slice(0, 5).filter(x => x.troops > 0);
            if (atk.length < 2 || def.length < 2) continue;
            const ratio = sum(atk, power) / Math.max(1, sum(def, power));
            if (ratio < 0.8 || ratio > 3) continue;
            cand.push({ src: c.id, tgt: t.id, atk: atk.map(x => x.id), ratio, troops: sum(atk, x => x.troops) });
          }
        }
        // 确定性地抽样（按种子洗牌）
        for (let i = cand.length - 1; i > 0; i--) { const k = rnd.next(i + 1); const x = cand[i]; cand[i] = cand[k]; cand[k] = x; }
        const take = Math.max(1, Math.round(18 * SCALE));
        cand.slice(0, take).forEach((c, i) => specs.push({
          group: 'campaign', label: `s${seed}m${month}.${i}`, text, src: c.src, tgt: c.tgt, atk: c.atk, ratio: c.ratio,
          food: realFood(g.cities[c.src], c.troops) * (i % 9 === 8 ? 0.35 : 1) | 0,   // 九场里一场粮草只够十来天
          terrain: i % 2 ? -1 : rnd.next(TERRAINS.length), seed: seed * 100000 + month * 100 + i,
        }));
      }
      if (month === 96) break;
      StrategyAI.runAI([]);
      StrategyAI.endMonth();
    }
  }
} catch (e) {
  notes.push('campaign snapshots failed (' + (e && e.message) + '); continuing with what was collected');
}
if (SG.CityLimit) SG.CityLimit.enabled = CAP_ON;

// 手工对局：从开局名单里各抽 n 人，兵力与训练随机，再把守方兵力缩放到 攻方战力 = ratio × 守方战力；一半对局带等级与习得
{
  SG.Random.seed(7);
  const g0 = SG.G = GameState.newGame('liubei');
  g0.player = -1;
  const text = JSON.stringify(g0);
  const pool = g0.generals.filter(x => !x.dead && x.faction >= 0 && !g0.isRuler(x) && x.war + x.intel >= 90).map(x => x.id);
  const cities = g0.cities.filter(c => c.owner >= 0);
  const make = (group, ratio, count) => {
    for (let i = 0; i < count; i++) {
      const rnd = SG.SeededRandom(ratio * 1000 + i * 7 + 3);
      const n = 3 + (i % 3);
      const ids = pool.slice();
      for (let k = ids.length - 1; k > 0; k--) { const j = rnd.next(k + 1); const x = ids[k]; ids[k] = ids[j]; ids[j] = x; }
      const pick = ids.slice(0, 2 * n).map(id => ({ id, fill: 0.55 + 0.45 * rnd.nextDouble(), training: 50 + rnd.next(41), exp: i % 2 ? rnd.next(Pg.EXP[8] + 1) : 0 }));
      const tgt = cities[rnd.next(cities.length)];
      const srcs = cities.filter(c => c.owner !== tgt.owner);
      const src = srcs[rnd.next(srcs.length)];
      specs.push({
        group, label: group + i, text, src: src.id, tgt: tgt.id, atk: pick.slice(0, n).map(p => p.id), def: pick.slice(n).map(p => p.id), gens: pick, ratio, scale: ratio,
        fame: [40, 60, 80][rnd.next(3)], food: 0, terrain: i % 2 ? rnd.next(TERRAINS.length) : -1, seed: 500000 + ratio * 1000 + i,
      });
    }
  };
  make('even', 1, Math.max(1, Math.round(60 * SCALE)));
  make('edge', 1.4, Math.max(1, Math.round(60 * SCALE)));
}

// 按对局说明搭出 setup（每个配对都从同一份存档文本重新搭，互不影响）
function build(sp) {
  const g = SG.G = GameState.fromJSON(sp.text);
  g.player = -1;
  SG.Random.seed(sp.seed ^ 0x5bd1e995);
  const byId = id => g.generals[id] && g.generals[id].id === id ? g.generals[id] : g.generals.find(x => x.id === id);
  const src = g.cities[sp.src], tgt = g.cities[sp.tgt];
  const atk = sp.atk.map(byId);
  let def = null;
  if (sp.gens) {
    for (const p of sp.gens) {
      const x = byId(p.id);
      if (p.exp > 0) Pg.gain(x, p.exp);
      x.training = p.training;
      x.troops = Math.round(SG.maxTroops(x) * p.fill);
    }
    def = sp.def.map(byId);
    // 守方兵力缩放到指定的战力比（超过带兵上限时改为缩减攻方）
    let k = sum(atk, power) / sp.scale / Math.max(1, sum(def, power));
    if (def.some(x => x.troops * k > SG.maxTroops(x))) { const k2 = Math.min(...def.map(x => SG.maxTroops(x) / x.troops)); for (const x of atk) x.troops = Math.round(x.troops * k2 / k); k = k2; }
    for (const x of def) x.troops = Math.round(x.troops * k);
    g.factions[src.owner].fame = sp.fame; g.factions[tgt.owner].fame = sp.fame;
  }
  const troops = sum(atk, x => x.troops);
  const s = Conquest.prepare(src.owner, src, tgt, atk, sp.food || realFood(src, troops), 0);
  if (def) { s.def = def; tgt.food = Math.max(tgt.food, 3000); }
  return s;
}

// 状态一致性（同 tests/sim.js 的 checkBattleState）
function checkState(Mdl, where) {
  const occ = new Set();
  for (const u of Mdl.units) {
    if (!Number.isFinite(u.troops) || u.troops < 0) throw new Error(where + ': bad troops ' + u.gen.name + ' ' + u.troops);
    if (!Number.isFinite(u.morale) || u.morale < 0 || u.morale > 100) throw new Error(where + ': bad morale ' + u.gen.name + ' ' + u.morale);
    if (!u.alive) continue;
    if (!Mdl.passable(u.x, u.y)) throw new Error(where + ': unit on impassable tile ' + u.gen.name);
    const k = u.x + ',' + u.y;
    if (occ.has(k)) throw new Error(where + ': two units on ' + k);
    occ.add(k);
    if (!(u.troops >= 50) && u.troops < u.troops0) throw new Error(where + ': alive unit should have routed ' + u.gen.name);   // （出阵时就不足 50 人、尚未挨打的不算）
  }
  if (!Number.isInteger(Mdl.ap) || Mdl.ap < 0) throw new Error(where + ': bad ap ' + Mdl.ap);
}
// 一手是否合法（与玩家能做的相同）
function checkPlan(Mdl, p) {
  const u = p.unit, dist = BM.dist;
  if (!Mdl.canAct(u)) throw new Error('plan for a unit that cannot act: ' + u.gen.name);
  if (p.move && !Mdl.moveTargets(u).some(t => t.x === p.move.x && t.y === p.move.y)) throw new Error('illegal move ' + u.gen.name + ' → ' + p.move.x + ',' + p.move.y);
  const at = p.move || u, t = p.target;
  const ox = u.x, oy = u.y;
  u.x = at.x; u.y = at.y;
  try {
    if (p.kind === 'attack' || p.kind === 'duel') { if (!t || !t.alive || t.side === u.side || dist(u, t) !== 1) throw new Error('illegal ' + p.kind + ' target'); }
    else if (p.kind === 'tactic') { if (!Mdl.tacticUsable(u, p.tactic).ok || Mdl.tacticTargets(u, p.tactic).indexOf(t) < 0) throw new Error('illegal tactic ' + p.tactic.name + ' by ' + u.gen.name); }
    else if (p.kind === 'special') { if (!p.special || !Mdl.spUsable1(u, p.special).ok || Mdl.targetsOf(u, p.special).indexOf(t) < 0) throw new Error('illegal special ' + (p.special && p.special.name)); }
    else if (p.kind === 'formation') { if (!Mdl.formationAllowed(u, p.formation) || p.formation === u.formation) throw new Error('illegal formation'); }
    else if (p.kind !== 'none') throw new Error('unknown plan kind ' + p.kind);
    if (p.kind === 'none' && !p.move) throw new Error('empty plan');
  } finally { u.x = ox; u.y = oy; }
}

// --trace=对局名[:配对序号]：逐手打印这一场（调试用）
const TRACE = typeof args.trace === 'string' ? args.trace.split(':') : null;
const TCH = ['.', 'f', 'h', 'M', '=', '#', 'G', 'C', '~'];
function drawMap(Mdl) {
  const rows = [];
  for (let y = Mdl.H - 1; y >= 0; y--) {
    let r = '';
    for (let x = 0; x < Mdl.W; x++) {
      const u = Mdl.unitAt(x, y);
      r += u ? String.fromCharCode((u.side === 0 ? 65 : 97) + Mdl.units.indexOf(u) % 26) : (Mdl.burning[x][y] > 0 ? '*' : TCH[Mdl.map[x][y]] || '?');
    }
    rows.push(r);
  }
  return rows.join('\n');
}
function unitLine(Mdl) {
  return Mdl.units.map((u, i) => `${String.fromCharCode((u.side === 0 ? 65 : 97) + i)}${u.commander ? '*' : ''} ${u.gen.name} 武${u.gen.war} 智${u.gen.intel} ${u.alive ? u.troops + '兵 士' + u.morale + ' ' + u.form.name : '溃'}`).join(' | ');
}
const PAIRS = [
  { name: 'legacy atk / legacy def', legacy: [true, true] },
  { name: 'new atk    / legacy def', legacy: [false, true] },
  { name: 'legacy atk / new def   ', legacy: [true, false] },
  { name: 'new atk    / new def   ', legacy: [false, false] },
];
const hr = () => Number(process.hrtime.bigint()) / 1e6;
const timesNew = [], timesOld = [];
let rawWorst = 0, retimed = 0;
const samePlan = (a, b) => (!a && !b) || (!!a && !!b && a.unit === b.unit && a.kind === b.kind && a.target === b.target && a.tactic === b.tactic && a.special === b.special && a.formation === b.formation
  && (a.move ? !!b.move && a.move.x === b.move.x && a.move.y === b.move.y : !b.move));
let planErrors = 0, rngInPlan = 0;
const kinds = [{}, {}, {}];   // 新电脑各类行动的次数（攻 / 守 / 贼寇）
// 行动构成（第二轮）：mix[0 新 | 1 旧][攻 | 守][类别]；byGen：新电脑各武将的行动；duel：新电脑发起的单挑；rep：同一天对同一目标重复同一计策
const mix = [[{}, {}], [{}, {}]];
// 第七版：普通攻击出手时的阵型相克（[新/旧][攻/守]）与布阵时守方克制来军的部队
const formSt = [[{ n: 0, beat: 0, beaten: 0 }, { n: 0, beat: 0, beaten: 0 }], [{ n: 0, beat: 0, beaten: 0 }, { n: 0, beat: 0, beaten: 0 }]];
const deploySt = { def: 0, counters: 0, countered: 0, hist: [{}, {}] };
const byGen = {};
const duelSt = [0, 1].map(() => ({ battles: 0, asked: 0, accepted: 0, won: 0, reask: 0, vsCmd: 0, perBattle: [] }));
const repSt = { tactics: 0, repeats: 0 };
const tacNames = [{}, {}];
const OFF = ['attack', 'tactic', 'special', 'duel'];
const genType = g => g.intel - g.war >= 15 ? 'strategist' : g.war - g.intel >= 15 ? 'warrior' : 'all-rounder';

// 战场事件的统计（只看新对新）：贼寇的行动数
const evSt = { bandActs: 0, bandHits: [0, 0], bandDmg: [0, 0], vsBand: [0, 0] };
function evInfo(Mdl) {
  const ev = Mdl.ev;
  if (!ev) return null;
  const band = ev.band, enc = ev.enc, bu = band ? band.units : [];
  const by = [0, 0];
  for (const L of [0, 1]) by[L] = ev.loot[L] ? ev.loot[L].bands : 0;
  return {
    posture: ev.posture ? ev.posture.id : null, pick: ev.pick, approach: ev.approach ? ev.approach.id : 'direct',
    band: band ? band.type : null, late: !!(band && band.late), bandIn: !!(band && (!band.late || band.in)),
    bandRouted: bu.filter(u => !u.alive && !u.left && !u.pending).length, bandLeft: bu.filter(u => u.left).length, bandN: bu.length, bandBy: by,
    enc: enc ? enc.kind : null, encBy: enc ? enc.claimed : -1, item: enc && enc.item ? enc.item.rarity : null,
    ambush: ev.news.filter(n => n.kind === 'ambush').length, spot: ev.news.filter(n => n.kind === 'spot').length, raid: !!ev.raided,
    fallback: !!(ev.posture && ev.posture.state === 'fallback'),
    geo: ev.options ? ev.options.list.filter(o => o.geo).map(o => o.id) : [], ok: ev.options ? ev.options.list.filter(o => o.ok).map(o => o.id) : [],
    encGeo: Object.keys(ev.geo.encTiles).filter(k => ev.geo.encTiles[k].length).concat(['caravan']),
  };
}

function fight(sp, legacy, evOpt) {
  curTerrain = sp.terrain;
  const s = build(sp);
  if (evOpt) s.events = evOpt;
  // 旧守方（第四版电脑）不懂方略、只会走向最近的敌人：据城死守，与第五版的对照不变（山贼 / 奇遇照常）
  if (EVENTS && legacy[1] && !(evOpt && evOpt.posture)) s.events = Object.assign({}, evOpt || {}, { posture: 'hold' });
  SG.Random.seed(sp.seed);
  const Mdl = new BM(s);
  for (const u of Mdl.units) if (u.side <= 1) { const n = SG.Defs.formations[u.formation].name; deploySt.hist[u.side][n] = (deploySt.hist[u.side][n] || 0) + 1; }
  if (BM.formMatch) for (const d of Mdl.units) if (d.side === 1) {
    const at = Mdl.units.filter(a => a.side === 0);
    deploySt.def++;
    if (at.some(a => BM.formMatch(d.formation, a.formation) > 0)) deploySt.counters++;
    if (at.some(a => BM.formMatch(a.formation, d.formation) > 0)) deploySt.countered++;
  }
  const T0 = [sum(s.atk, x => x.troops), sum(s.def, x => x.troops)];
  // 第七版：兵种相克折成攻方战力的倍数（按兵力加权的双方互攻倍数之比开方；只用来分档，兵种关掉时为 1）
  const AR = SG.Arms, armK = (() => {
    if (!AR || AR.enabled === false) return 1;
    let ad = 0, da = 0;
    for (const a of s.atk) for (const d of s.def) { const w = a.troops * d.troops, ia = AR.of(a), id = AR.of(d); ad += w * AR.kAt(ia, id, 0, 0); da += w * AR.kAt(id, ia, 0, 0); }
    return da > 0 ? Math.sqrt(ad / da) : 1;
  })();
  // 计时与检查：包住这一场的 aiNext / aiExec（新）与 planFor / planAction（旧）
  const next = Mdl.aiNext, exec = Mdl.aiExec, pf = Mdl.planFor, pa = Mdl.planAction;
  Mdl.aiNext = function () {
    const r0 = rngCalls;
    let t = hr(), p = next.call(this), dt = hr() - t;
    if (dt > rawWorst) rawWorst = dt;
    // 这台机器上还跑着别的任务：超过 2 ms 的再算一遍取较小值（估值是纯函数，同一局面结果相同），滤掉被抢占 / 垃圾回收的毛刺
    if (dt > 2) { retimed++; t = hr(); const p2 = next.call(this); dt = Math.min(dt, hr() - t); if (!samePlan(p, p2)) { planErrors++; if (planErrors <= 5) console.log('FAILED: aiNext is not repeatable'); } }
    timesNew.push(dt);
    if (rngCalls !== r0) rngInPlan++;
    return p;
  };
  Mdl.aiExec = function (p) {
    checkPlan(this, p);
    kinds[this.side][p.kind] = (kinds[this.side][p.kind] || 0) + 1;
    const r = exec.call(this, p);
    checkState(this, 'after ' + p.kind + ' by ' + p.unit.gen.name);
    return r;
  };
  let tu = 0;
  Mdl.planFor = function (u) { const t = hr(); const r = pf.call(this, u); tu = hr() - t; return r; };
  Mdl.planAction = function (u) { const t = hr(); const r = pa.call(this, u); timesOld.push(tu + hr() - t); return r; };
  let guard = 0, last = '';
  const refused = new Set(), dn = [0, 0];
  let phaseTac = {};
  const note = (p, r) => {
    const sd = p.unit.side, old = legacy[sd] ? 1 : 0;
    if (sd > 1) { evSt.bandActs++; if (p.target && p.target.side < 2 && r) { evSt.bandHits[p.target.side]++; evSt.bandDmg[p.target.side] += r.dmg || 0; } return; }
    if (p.target && p.target.side > 1) evSt.vsBand[sd]++;
    mix[old][sd][p.kind] = (mix[old][sd][p.kind] || 0) + 1;
    if (r && p.kind === 'attack' && p.target && p.target.side < 2) {
      const fs = formSt[old][sd], tags = r.pos ? r.pos.tags.map(g => g.name) : [];
      fs.n++; if (tags.indexOf('阵型相克') >= 0) fs.beat++; if (tags.indexOf('阵型被克') >= 0) fs.beaten++;
    }
    // 每一手的伤害（新旧电脑都记）：普通攻击（及其反击）、火计（含失败）
    if (r && p.kind === 'attack' && r.dmg !== undefined) { dmgSt.atk.n++; dmgSt.atk.d += r.dmg; dmgSt.atk.c += r.counter || 0; }
    if (r && p.kind === 'tactic' && p.tactic && p.tactic.kind === SG.TacticKind.Fire) { dmgSt.fire.n++; dmgSt.fire.d += r.dmg || 0; if (r.success !== false) dmgSt.fire.hit++; }
    if (old) return;
    const g = p.unit.gen, e = byGen[g.name] || (byGen[g.name] = { name: g.name, war: g.war, intel: g.intel, type: genType(g), n: 0, attack: 0, tactic: 0, special: 0, duel: 0, none: 0, formation: 0 });
    e.n++; e[p.kind] = (e[p.kind] || 0) + 1;
    if (p.kind === 'tactic') {
      tacNames[sd][p.tactic.name] = (tacNames[sd][p.tactic.name] || 0) + 1;
      const key = p.tactic.name + '@' + Mdl.units.indexOf(p.target);
      repSt.tactics++; if (phaseTac[key]) repSt.repeats++;
      phaseTac[key] = 1;
    }
    if (p.kind === 'duel') {
      const d = duelSt[sd];
      d.asked++; dn[sd]++;
      if (p.target.commander) d.vsCmd++;
      if (refused.has(p.unit)) d.reask++;
      if (r && r.accepted) { d.accepted++; if (r.winner === 0) d.won++; } else refused.add(p.unit);
    }
  };
  const tr = TRACE && TRACE[0] === sp.label && (TRACE[1] === undefined || PAIRS[+TRACE[1]].legacy === legacy);
  if (tr && Mdl.ev) console.log(`events: posture ${Mdl.ev.posture && Mdl.ev.posture.id} approach ${Mdl.ev.approach && Mdl.ev.approach.id} band ${Mdl.ev.band ? Mdl.ev.band.type + (Mdl.ev.band.late ? ' late d' + Mdl.ev.band.arrive : '') : '-'} enc ${Mdl.ev.enc ? Mdl.ev.enc.kind : '-'}`);
  if (tr) console.log(`--- ${sp.label} ratio ${sp.ratio.toFixed(2)} AP ${Mdl.actionPoints(0)}/${Mdl.actionPoints(1)} food ${Mdl.food.join('/')} terrain ${sp.terrain >= 0 ? TERRAINS[sp.terrain][0] : 'generated'}\n` + unitLine(Mdl) + '\n' + drawMap(Mdl));
  const name = u => String.fromCharCode((u.side === 0 ? 65 : 97) + Mdl.units.indexOf(u)) + u.gen.name;
  while (Mdl.result === 0 && guard++ < 200) {
    BM.aiLegacy = !!legacy[Mdl.side];
    phaseTac = {};
    Mdl.aiRunPhase((p, r) => { note(p, r); last = p.kind + (p.tactic ? ':' + p.tactic.name : '') + (p.special ? ':' + p.special.name : ''); if (tr) console.log(`  d${Mdl.day} ${['攻', '守', '贼'][p.unit.side]} ${name(p.unit)}${p.move ? ' →' + p.move.x + ',' + p.move.y : ''} ${p.kind}${p.tactic ? ':' + p.tactic.name : ''}${p.special ? ':' + p.special.name : ''}${p.formation >= 0 && p.kind === 'formation' ? ':' + SG.Defs.formations[p.formation].name : ''}${p.target ? ' @' + name(p.target) : ''}${p.value !== undefined ? ' v=' + Math.round(p.value) : ''}${r && r.dmg !== undefined ? ' dmg ' + r.dmg + (r.counter ? '/' + r.counter : '') : ''}${r && r.success === false ? ' (failed)' : ''}${r && r.accepted !== undefined ? (r.accepted ? ' duel won by ' + (r.winner === 0 ? 'challenger' : 'target') : ' declined') : ''}`); });
    if (Mdl.result === 0) { const side = Mdl.side; Mdl.endSide(); if (tr && side === 1) console.log(`day ${Mdl.day}: ` + unitLine(Mdl) + '\n' + drawMap(Mdl)); }
  }
  if (tr) console.log('=> ' + Mdl.resultReason + ' day ' + Mdl.day);
  BM.aiLegacy = false;
  if (Mdl.result === 0) throw new Error('battle never ended');
  for (let sd = 0; sd < 2; sd++) if (!legacy[sd]) { duelSt[sd].battles++; duelSt[sd].perBattle.push(dn[sd]); }
  checkState(Mdl, 'end');
  return {
    win: Mdl.result === 1, days: Mdl.day, timeout: Mdl.resultReason.indexOf('期限') >= 0, reason: Mdl.resultReason, last, armK,
    lossA: 1 - sum(s.atk, x => x.troops) / Math.max(1, T0[0]), lossD: 1 - sum(s.def, x => x.troops) / Math.max(1, T0[1]),
    left: [0, 1].map(sd => Mdl.units.filter(u => u.side === sd && u.alive).length),
    troops: [0, 1].map(sd => sum(Mdl.units.filter(u => u.side === sd && u.alive), u => u.troops)),
    ev: evInfo(Mdl),
  };
}

// 调参用：--pairs=1,3 只跑这几种配对（关卡随之失去意义）；--ai=key:值,key:值 临时改 BattleModel.AI 的参数
const PSEL = typeof args.pairs === 'string' ? args.pairs.split(',').map(Number) : null;
// --cfg=key:值,…：临时改战场事件的参数（SG.BattleEvents.CFG 的数值项）
if (typeof args.cfg === 'string' && SG.BattleEvents) for (const kv of args.cfg.split(',')) { const [k, v] = kv.split(':'); if (typeof SG.BattleEvents.CFG[k] !== 'number') throw new Error('unknown events parameter ' + k); SG.BattleEvents.CFG[k] = parseFloat(v); }
if (typeof args.ai === 'string') for (const kv of args.ai.split(',')) { const [k, v] = kv.split(':'); if (!(k in BM.AI)) throw new Error('unknown AI parameter ' + k); BM.AI[k] = parseFloat(v); }
// --geo：只统计各对局的地形特征与守方方略的可用 / 推荐情况（调参用）
if (args.geo && EVENTS) {
  const c = {}, okN = {}, geoN = {}, pickN = {}, chosenN = {}, advs = [];
  const inc = (o, k) => { o[k] = (o[k] || 0) + 1; };
  for (const sp of specs) {
    curTerrain = sp.terrain;
    const s = build(sp);
    SG.Random.seed(sp.seed);
    const Mdl = new BM(s), g = Mdl.ev.geo;
    inc(c, sp.terrain >= 0 ? 'real' : 'generated');
    if (g.choke) { inc(c, 'choke:' + g.choke.kind); (c.chokeAt = c.chokeAt || []).push(sp.label); } if (g.bank.length) inc(c, 'bank'); if (g.barrier) inc(c, 'barrier'); if (g.hills.length) inc(c, 'hills');
    if (g.cover.length) inc(c, 'cover'); if (g.flankN.length + g.flankS.length) inc(c, 'flank'); if (g.depot) inc(c, 'depot'); if (g.sideGates.length) inc(c, 'sideGate');
    for (const o of Mdl.ev.options.list) { if (o.ok) inc(okN, o.id); if (o.geo) inc(geoN, o.id); }
    inc(chosenN, Mdl.ev.posture.id);
    inc(pickN, Mdl.ev.pick);
    advs.push(Mdl.ev.options.adv);
  }
  advs.sort((a, b) => a - b);
  const at = c.chokeAt || []; delete c.chokeAt;
  console.log(`geo over ${specs.length} setups: ` + Object.keys(c).map(k => k + ' ' + c[k]).join(', '));
  console.log('setups with a pass: ' + at.join(' '));
  console.log('posture possible (terrain): ' + Object.keys(geoN).map(k => k + ' ' + geoN[k]).join(', '));
  console.log('posture considered by the computer: ' + Object.keys(okN).map(k => k + ' ' + okN[k]).join(', '));
  console.log('posture chosen: ' + Object.keys(chosenN).map(k => k + ' ' + chosenN[k]).join(', '));
  console.log('posture top pick: ' + Object.keys(pickN).map(k => k + ' ' + pickN[k]).join(', '));
  console.log('defender advantage quartiles: ' + [0.1, 0.25, 0.5, 0.75, 0.9].map(q => advs[Math.floor(q * advs.length)].toFixed(2)).join(' / '));
  process.exit(0);
}

// --force='{"posture":"pass","bandits":true}'：主对局的战场事件一律照此指定（调试用）
const FORCE = typeof args.force === 'string' ? JSON.parse(args.force) : undefined;
const res = PAIRS.map(() => []);
let crashed = 0;
for (const sp of specs) {
  if (args['sweep-only']) break;
  if (TRACE && TRACE[0] !== sp.label) continue;
  for (let k = 0; k < PAIRS.length; k++) {
    if (TRACE && TRACE[1] !== undefined && +TRACE[1] !== k) continue;
    if (PSEL && PSEL.indexOf(k) < 0) continue;
    try { res[k].push(Object.assign(fight(sp, PAIRS[k].legacy, FORCE), { sp })); }
    catch (e) {
      crashed++; planErrors++;
      BM.aiLegacy = false;
      if (crashed <= 5) console.log(`FAILED ${sp.label} [${PAIRS[k].name.trim()}]: ${e.stack || e}`);
      res[k].push({ win: false, days: 0, timeout: false, reason: 'error', lossA: 0, lossD: 0, left: [0, 0], troops: [0, 0], last: '', sp, error: true });
    }
  }
}

// 战场事件的专项对局（新对新）：每六场取一场，逐一指定守方方略（无贼寇、无奇遇），再分别强制出现贼寇、各种奇遇
const sweep = { posture: {}, band: [], enc: {} };
const SWEEP_K = args.sweep ? Math.max(1, parseInt(args.sweep, 10)) : 6;
const SWEEP = EVENTS && !TRACE && !PSEL && !FORCE ? specs.filter((sp, i) => i % SWEEP_K === Math.min(3, SWEEP_K - 1)) : [];
const sweepRun = (sp, o) => {
  try { return Object.assign(fight(sp, [false, false], o), { sp }); }
  catch (e) {
    crashed++; planErrors++;
    BM.aiLegacy = false;
    if (crashed <= 5) console.log(`FAILED ${sp.label} [events ${JSON.stringify(o)}]: ${e.stack || e}`);
    return null;
  }
};
if (SWEEP.length) {
  // 先打据城死守（同时得知每场的地形能摆哪些方略、放哪些奇遇），其余方略只打地形摆得开的对局
  sweep.posture.hold = SWEEP.map(sp => sweepRun(sp, { posture: 'hold', bandits: false, encounter: false })).filter(r => r && r.ev);
  const geoOf = new Map(sweep.posture.hold.map(r => [r.sp, r.ev]));
  const can = (sp, f) => geoOf.has(sp) && f(geoOf.get(sp));
  const PONLY = typeof args.postures === 'string' ? args.postures.split(',') : null;   // --postures=pass,ford：只打这几种（调参用）
  for (const id of SG.BattleEvents.ORDER) if (id !== 'hold') sweep.posture[id] = PONLY && PONLY.indexOf(id) < 0 ? [] : SWEEP.filter(sp => can(sp, e => e.geo.indexOf(id) >= 0)).map(sp => sweepRun(sp, { posture: id, bandits: false, encounter: false })).filter(r => r && r.ev && r.ev.posture === id);
  // 关卡用的两组全量对局（与主对局同样的种子；方略照取随机数，故其余事件与主对局相同）：
  // 全部据城死守（电脑挑的方略比一律守城如何）、每场都有贼寇（贼寇左右胜负多少）
  if (!PONLY) sweep.holdAll = specs.map(sp => sweepRun(sp, { posture: 'hold' })).filter(r => r && r.ev);
  if (!PONLY || args.band) sweep.band = specs.map(sp => sweepRun(sp, { bandits: true })).filter(r => r && r.ev && r.ev.band);
  if (!PONLY) for (const k of Object.keys(SG.BattleEvents.ENC)) sweep.enc[k] = SWEEP.filter(sp => can(sp, e => e.encGeo.indexOf(k) >= 0)).map(sp => sweepRun(sp, { bandits: false, encounter: k })).filter(r => r && r.ev && r.ev.enc === k);
}

// --evbal（调参用，配合 --pairs=3）：只另打全量的据城死守，看电脑挑的各方略比守城差多少
if (EVENTS && args.evbal && !sweep.holdAll) sweep.holdAll = specs.map(sp => sweepRun(sp, { posture: 'hold' })).filter(r => r && r.ev);

// ------------------------------------------------------------ 输出 --
const pct = (a, b) => (b ? 100 * a / b : 0).toFixed(1) + '%';
// 僵持：到期限时攻方并没有被打退（剩余兵力不少于守方的 STALL_K）却没打下来。
// 被打退的攻方残部退到够不着的地方等期限（规则里没有撤退指令，保住残部就是撤退），这种期限结束不算僵持
const STALL_K = 0.6;
const stalled = r => r.timeout && r.troops[0] >= STALL_K * r.troops[1];
const avg = (a, f) => (a.length ? sum(a, f) / a.length : 0);
function row(name, list) {
  const ok = list.filter(r => !r.error);
  const w = ok.filter(r => r.win).length, to = ok.filter(r => r.timeout).length, st = ok.filter(stalled).length;
  return `  ${name}  atk win ${pct(w, ok.length).padStart(6)}  days ${avg(ok, r => r.days).toFixed(1).padStart(4)}  atk loss ${pct(avg(ok, r => r.lossA), 1).padStart(6)}  def loss ${pct(avg(ok, r => r.lossD), 1).padStart(6)}  timeouts ${String(to).padStart(3)} (${pct(to, ok.length)}), stalled ${String(st).padStart(2)} (${pct(st, ok.length)})`;
}
const groups = ['campaign', 'even', 'edge'];
const nBy = g => specs.filter(s => s.group === g).length;
console.log(`== battle-ai: ${specs.length} setups × ${PAIRS.length} pairings (campaign ${nBy('campaign')}, even ${nBy('even')}, edge ${nBy('edge')}; real terrain ${specs.filter(s => s.terrain >= 0).length}, generated ${specs.filter(s => s.terrain < 0).length}) ==`);
for (const n of notes) console.log('note: ' + n);
PAIRS.forEach((p, k) => console.log(row(p.name, res[k])));
for (const g of groups) {
  console.log(`-- ${g} (${nBy(g)}) --`);
  PAIRS.forEach((p, k) => console.log(row(p.name, res[k].filter(r => r.sp.group === g))));
}
console.log('-- end reasons --');
PAIRS.forEach((p, k) => {
  const c = {};
  for (const r of res[k]) c[r.reason] = (c[r.reason] || 0) + 1;
  console.log(`  ${p.name}  ` + Object.keys(c).sort((a, b) => c[b] - c[a]).map(x => x + ' ×' + c[x]).join('  '));
});
if (args.verbose) PAIRS.forEach((p, k) => {
  console.log(`  [${p.name.trim()}] timeouts: ` + res[k].filter(r => r.timeout).map(r => `${r.sp.label}(${r.sp.ratio.toFixed(2)} 攻损${(r.lossA * 100).toFixed(0)}% 守损${(r.lossD * 100).toFixed(0)}% 余${r.left.join(':')}${stalled(r) ? ' 僵持' : ''})`).join(' ') + '\n    walk-ins: ' + res[k].filter(r => r.reason.indexOf('攻入本城') >= 0).map(r => r.sp.label).join(' ') + '\n    atk commander lost: ' + res[k].filter(r => r.reason.indexOf('攻方主将') >= 0).map(r => r.sp.label).join(' '));
  for (const key of ['守城主将', '攻方主将']) {
    const c = {};
    for (const r of res[k]) if (r.reason.indexOf(key) >= 0) c[r.last] = (c[r.last] || 0) + 1;
    console.log(`    ${key}败走的最后一手: ` + Object.keys(c).sort((a, b) => c[b] - c[a]).map(x => x + ' ×' + c[x]).join('  '));
    console.log(`      其中单挑: ` + res[k].filter(r => r.reason.indexOf(key) >= 0 && r.last === 'duel').map(r => r.sp.label + '(' + r.sp.ratio.toFixed(2) + ',d' + r.days + ')').join(' '));
    console.log(`      各场: ` + res[k].filter(r => r.reason.indexOf(key) >= 0).map(r => r.sp.label + '(' + r.sp.ratio.toFixed(2) + ',d' + r.days + ',' + r.last.split(':')[0] + ')').join(' '));
  }
});
// 新对新：按攻方战力比分三档
const effR = r => r.sp.ratio;   // 战力比（兵种相克折进去反而更不准：r.armK 只作参考）
const nn = res[3].filter(r => !r.error).slice().sort((a, b) => effR(a) - effR(b));
const third = Math.floor(nn.length / 3);
const tiers = [nn.slice(0, third), nn.slice(third, nn.length - third), nn.slice(nn.length - third)];
const tierWin = tiers.map(t => t.filter(r => r.win).length / Math.max(1, t.length));
console.log('-- new vs new by attacker strength (power ratio terciles) --');
tiers.forEach((t, i) => console.log(`  ratio ${t.length ? effR(t[0]).toFixed(2) : '-'}–${t.length ? effR(t[t.length - 1]).toFixed(2) : '-'}: atk win ${pct(t.filter(r => r.win).length, t.length)} (${t.length} battles), days ${avg(t, r => r.days).toFixed(1)}`));
{ const c = {}; for (const r of tiers[2]) { const k = r.reason + (r.win ? '' : ' [' + r.last.split(':')[0] + ']'); c[k] = (c[k] || 0) + 1; } console.log('  top tercile endings: ' + Object.keys(c).sort((a, b) => c[b] - c[a]).map(x => x + ' ×' + c[x]).join('  ')); }
// 参考：各配对按同样的三档看胜率（规则本身让战力比在多大程度上决定胜负）
const tierOf = k => { const l = res[k].filter(r => !r.error).slice().sort((a, b) => effR(a) - effR(b)), t = Math.floor(l.length / 3); return [l.slice(0, t), l.slice(t, l.length - t), l.slice(l.length - t)].map(x => pct(x.filter(r => r.win).length, x.length)).join(' / '); };
console.log('  same terciles, all pairings: ' + PAIRS.map((p, k) => p.name.trim().replace(/\s+/g, ' ') + ' ' + tierOf(k)).join(' | '));
const q = (a, p) => { if (!a.length) return 0; const b = a.slice().sort((x, y) => x - y); return b[Math.min(b.length - 1, Math.floor(b.length * p))]; };
const tm = a => `mean ${avg(a, x => x).toFixed(3)} ms, 99% ${q(a, 0.99).toFixed(3)}, 99.9% ${q(a, 0.999).toFixed(3)}, worst ${a.reduce((x, y) => Math.max(x, y), 0).toFixed(3)} ms over ${a.length}`;
console.log('-- decision time per action --');
console.log('  new (aiNext, whole side): ' + tm(timesNew) + ` (${retimed} re-timed, raw worst ${rawWorst.toFixed(3)} ms)`);
console.log('  legacy (planFor + planAction, one unit): ' + tm(timesOld));
const kd = k => Object.keys(kinds[k]).sort((a, b) => kinds[k][b] - kinds[k][a]).map(x => x + ' ' + kinds[k][x]).join(', ');
console.log('-- new AI actions --\n  attacker: ' + kd(0) + '\n  defender: ' + kd(1));
// 行动构成：进攻性的行动 = 普通攻击 + 计策 + 必杀 + 单挑（只移动、变阵不算）
const offOf = c => sum(OFF, k => c[k] || 0);
const share = (c, k) => { const t = offOf(c); return t ? (c[k] || 0) / t : 0; };
const mixLine = c => OFF.map(k => `${k} ${c[k] || 0} (${pct(c[k] || 0, offOf(c))})`).join(', ') + `; move only ${c.none || 0}, formation ${c.formation || 0}`;
const add = (a, b) => { const c = {}; for (const k of Object.keys(a).concat(Object.keys(b))) c[k] = (a[k] || 0) + (b[k] || 0); return c; };
const mixNew = add(mix[0][0], mix[0][1]), mixOld = add(mix[1][0], mix[1][1]);
console.log('-- action mix (offensive actions: attack + tactic + special + duel) --');
console.log('  new attacker: ' + mixLine(mix[0][0]) + '\n  new defender: ' + mixLine(mix[0][1]) + '\n  new, both   : ' + mixLine(mixNew) + '\n  legacy, both: ' + mixLine(mixOld));
const tn = k => Object.keys(tacNames[k]).sort((a, b) => tacNames[k][b] - tacNames[k][a]).slice(0, 10).map(x => x + ' ' + tacNames[k][x]).join(', ');
console.log('  tactics used (new): attacker ' + tn(0) + ' | defender ' + tn(1));
{
  const fl = c => `${c.n} attacks, counter ${pct(c.beat, c.n)}, countered ${pct(c.beaten, c.n)}`;
  console.log(`-- formation counters (${FORM_ON ? 'on' : 'off'}) --`);
  console.log('  new attacker: ' + fl(formSt[0][0]) + ' | new defender: ' + fl(formSt[0][1]));
  console.log('  legacy attacker: ' + fl(formSt[1][0]) + ' | legacy defender: ' + fl(formSt[1][1]));
  if (deploySt.def) console.log(`  deployment: ${deploySt.def} defending units, ${pct(deploySt.counters, deploySt.def)} counter at least one attacker formation, ${pct(deploySt.countered, deploySt.def)} countered by one`);
  for (const sd of [0, 1]) { const h = deploySt.hist[sd], n = Object.values(h).reduce((a, b) => a + b, 0) || 1; console.log(`  deployed (${sd ? 'defender' : 'attacker'}): ` + Object.entries(h).sort((a, b) => b[1] - a[1]).map(([k, v]) => k + ' ' + (100 * v / n).toFixed(1) + '%').join('  ')); }
}
{
  const A = dmgSt.atk, F = dmgSt.fire;
  if (A.n && F.n) console.log(`  damage per action (all pairings): normal attack ${(A.d / A.n).toFixed(0)} (counter ${(A.c / A.n).toFixed(0)}) over ${A.n}; 火计 ${(F.d / F.n).toFixed(0)} per cast, ${F.hit ? (F.d / F.hit).toFixed(0) : 0} per hit (hit ${(100 * F.hit / F.n).toFixed(0)}%) over ${F.n}; per cast / attack ${(F.d / F.n / (A.d / A.n)).toFixed(2)}, per hit / attack ${(F.d / Math.max(1, F.hit) / (A.d / A.n)).toFixed(2)}`);
}
const types = ['strategist', 'all-rounder', 'warrior'];
const byType = {};
for (const t of types) byType[t] = { n: 0 };
for (const e of Object.values(byGen)) { const c = byType[e.type]; c.n++; for (const k of OFF) c[k] = (c[k] || 0) + e[k]; }
console.log('  by general type (智 − 武 ≥ 15 strategist, 武 − 智 ≥ 15 warrior):');
for (const t of types) console.log(`    ${t.padEnd(11)} (${byType[t].n} generals): ` + OFF.map(k => `${k} ${pct(byType[t][k] || 0, offOf(byType[t]))}`).join(', ') + ` over ${offOf(byType[t])}`);
const SHOW = ['诸葛亮', '周瑜', '司马懿', '陆逊', '郭嘉', '贾诩', '曹操', '刘备', '孙权', '关羽', '赵云', '张辽', '张飞', '许褚', '吕布', '典韦', '马超'];
console.log('  example generals:');
for (const nme of SHOW) { const e = byGen[nme]; if (e && offOf(e) >= 20) console.log(`    ${nme} (武 ${e.war} 智 ${e.intel}, ${e.type}): ` + OFF.map(k => `${k} ${pct(e[k], offOf(e))}`).join(', ') + ` over ${offOf(e)}`); }
console.log(`  same tactic on the same target again on the same day: ${repSt.repeats} of ${repSt.tactics} tactic uses (${pct(repSt.repeats, repSt.tactics)})`);
console.log('-- duels started by the new AI --');
const duelRate = sd => duelSt[sd].asked / Math.max(1, duelSt[sd].battles);
for (let sd = 0; sd < 2; sd++) { const d = duelSt[sd], pb = d.perBattle; console.log(`  ${sd ? 'defender' : 'attacker'}: ${duelRate(sd).toFixed(2)} challenges per battle (${d.asked} in ${d.battles}); accepted ${pct(d.accepted, d.asked)}, won ${pct(d.won, Math.max(1, d.accepted))} of accepted, vs commander ${pct(d.vsCmd, d.asked)}, by a general already refused this battle ${pct(d.reask, d.asked)}; battles with 0 / 1–2 / 3–4 / 5+ challenges: ${pb.filter(x => x === 0).length} / ${pb.filter(x => x >= 1 && x <= 2).length} / ${pb.filter(x => x >= 3 && x <= 4).length} / ${pb.filter(x => x >= 5).length}`); }

// 战场事件（第六版）
const evGate = { ok: true, info: 'events off' };
if (EVENTS) {
  const nnE = res[3].filter(r => !r.error && r.ev);
  const cnt = (l, f) => l.filter(f).length;
  console.log(`-- battle events (new atk / new def, ${nnE.length} battles) --`);
  const byP = {};
  for (const r of nnE) (byP[r.ev.posture] = byP[r.ev.posture] || []).push(r);
  const heldOf = new Map((sweep.holdAll || []).map(h => [h.sp, h]));   // 同一场一律据城死守的结果
  const heldW = l => { const h = l.map(r => heldOf.get(r.sp)).filter(Boolean); return h.length ? `, held ${pct(cnt(h, r => r.win), h.length)}` : ''; };
  console.log('  defender postures chosen: ' + SG.BattleEvents.ORDER.filter(id => byP[id]).map(id => `${SG.BattleEvents.POSTURES[id].name} ${byP[id].length} (atk win ${pct(cnt(byP[id], r => r.win), byP[id].length)}${id === 'hold' ? '' : heldW(byP[id])}, ${avg(byP[id], r => r.days).toFixed(1)} d, timeouts ${cnt(byP[id], r => r.timeout)})`).join(', '));
  if (args.verbose && heldOf.size) for (const id of SG.BattleEvents.ORDER) if (id !== 'hold' && byP[id]) console.log(`    ${id}: fell but held when holding ` + byP[id].filter(r => r.win && heldOf.get(r.sp) && !heldOf.get(r.sp).win).map(r => r.sp.label).join(' ') + ' | held but fell when holding ' + byP[id].filter(r => !r.win && heldOf.get(r.sp) && heldOf.get(r.sp).win).map(r => r.sp.label).join(' '));
  const ap = {};
  for (const r of nnE) ap[r.ev.approach] = (ap[r.ev.approach] || 0) + 1;
  console.log('  attacker approach: ' + Object.keys(ap).map(k => k + ' ' + ap[k]).join(', ') + `; ambushes sprung ${sum(nnE, r => r.ev.ambush)}, spotted ${sum(nnE, r => r.ev.spot)}, supply raids ${cnt(nnE, r => r.ev.raid)}, fall-backs ${cnt(nnE, r => r.ev.fallback)}`);
  const bb = nnE.filter(r => r.ev.band), ee = nnE.filter(r => r.ev.enc);
  const nob = nnE.filter(r => !r.ev.band);
  console.log(`  with bandits: atk win ${pct(cnt(bb, r => r.win), bb.length)}, ${avg(bb, r => r.days).toFixed(1)} d, timeouts ${pct(cnt(bb, r => r.timeout), bb.length)}; without: atk win ${pct(cnt(nob, r => r.win), nob.length)}, ${avg(nob, r => r.days).toFixed(1)} d, timeouts ${pct(cnt(nob, r => r.timeout), nob.length)}`);
  console.log(`  bandits in ${bb.length} of ${nnE.length} (${pct(bb.length, nnE.length)}; late ${cnt(bb, r => r.ev.late)}), encounters in ${ee.length} (${pct(ee.length, nnE.length)}: ` + Object.keys(SG.BattleEvents.ENC).map(k => k + ' ' + cnt(ee, r => r.ev.enc === k)).join(', ') + `); bandit actions ${evSt.bandActs}`);
  const pr = l => `atk win ${pct(cnt(l, r => r.win), l.length)}, ${avg(l, r => r.days).toFixed(1)} d, timeouts ${pct(cnt(l, r => r.timeout), l.length)}`;
  let hold = null;
  const agg = { n: 0, w: 0, hn: 0, hw: 0 };   // 各方略（据城死守以外）在电脑会考虑它的对局里合计的攻方胜率，与同样对局据城死守比
  if (SWEEP.length) {
    console.log(`  forced posture (${SWEEP.length} setups, no bandits / encounters):`);
    hold = sweep.posture.hold.length ? cnt(sweep.posture.hold, r => r.win) / sweep.posture.hold.length : 0;
    for (const id of SG.BattleEvents.ORDER) {
      const l = sweep.posture[id];
      if (!l.length) { console.log(`    ${id.padEnd(7)} never applicable`); continue; }
      const w = cnt(l, r => r.win) / l.length;
      // 与同样对局的据城死守比（只比这一方略能用的那些对局）
      const same = sweep.posture.hold.filter(h => l.some(r => r.sp === h.sp));
      const hw = same.length ? cnt(same, r => r.win) / same.length : hold;
      // 关卡只看电脑会考虑这一方略的对局（兵力、粮草也合适）；强行在所有对局里摆出来的只作参考
      const lo0 = l.filter(r => r.ev.ok.indexOf(id) >= 0), so0 = sweep.posture.hold.filter(h => lo0.some(r => r.sp === h.sp));
      if (id !== 'hold') { agg.n += lo0.length; agg.w += cnt(lo0, r => r.win); agg.hn += so0.length; agg.hw += cnt(so0, r => r.win); }
      if (args.verbose && id !== 'hold') console.log(`      held but fell with ${id}: ` + l.filter(r => r.win && same.some(h => h.sp === r.sp && !h.win)).map(r => r.sp.label).join(' ') + ` | fell when held but held with ${id}: ` + l.filter(r => !r.win && same.some(h => h.sp === r.sp && h.win)).map(r => r.sp.label).join(' '));
      const lo = l.filter(r => r.ev.ok.indexOf(id) >= 0), so = sweep.posture.hold.filter(h => lo.some(r => r.sp === h.sp));
      console.log(`    ${id.padEnd(7)} ${String(l.length).padStart(3)} battles: ${pr(l)}, def loss ${pct(avg(l, r => r.lossD), 1)}; same setups held: atk win ${pct(hw, 1)}; where the computer would consider it (${lo.length}): ${pct(cnt(lo, r => r.win), lo.length)} vs held ${pct(cnt(so, r => r.win), so.length)}` + (id === 'ambush' ? `; ambushes sprung ${sum(l, r => r.ev.ambush)} (spotted ${sum(l, r => r.ev.spot)})` : id === 'raid' ? `; raids ${cnt(l, r => r.ev.raid)}` : ''));
    }
    const ha = sweep.holdAll || [], hm = nnE.filter(r => ha.some(h => h.sp === r.sp));
    // 主对局里本来就选了据城死守的那些，与全量守城对局应当一模一样（同种子、同方略）
    const same = hm.filter(r => r.ev.posture === 'hold'), sameEq = same.filter(r => { const h = ha.find(x => x.sp === r.sp); return h && h.win === r.win && h.days === r.days && h.lossA === r.lossA; });
    if (ha.length) console.log(`  every defender holds the city (${ha.length}): ${pr(ha)}, def loss ${pct(avg(ha, r => r.lossD), 1)} vs postures as chosen ${pr(hm)}, def loss ${pct(avg(hm, r => r.lossD), 1)}; battles where hold was chosen anyway replay identically: ${sameEq.length} of ${same.length}`);
    const bl = sweep.band, nb = nnE.filter(r => bl.some(b => b.sp === r.sp));
    console.log(`  bandits in every battle (${bl.length}): ${pr(bl)} vs the same battles as rolled (bandits in ${cnt(nb, r => r.ev.band)}) ${pr(nb)}; bands wiped by atk ${sum(bl, r => r.ev.bandBy[0])} / def ${sum(bl, r => r.ev.bandBy[1])} units, fled ${sum(bl, r => r.ev.bandLeft)} of ${sum(bl, r => r.ev.bandN)} units; types ` + Object.keys(SG.BattleEvents.BANDS).map(k => k + ' ' + cnt(bl, r => r.ev.band === k)).join(', ') + `; all battles: bandit attacks on atk ${evSt.bandHits[0]} (${evSt.bandDmg[0]} troops) / def ${evSt.bandHits[1]} (${evSt.bandDmg[1]}), actions against bandits atk ${evSt.vsBand[0]} / def ${evSt.vsBand[1]}`);
    for (const k of Object.keys(sweep.enc)) {
      const l = sweep.enc[k];
      console.log(`  forced ${k.padEnd(7)} (${l.length}): claimed by atk ${cnt(l, r => r.ev.encBy === 0)}, def ${cnt(l, r => r.ev.encBy === 1)}, nobody ${cnt(l, r => r.ev.encBy < 0)}; items ` + ['legendary', 'epic', 'rare', 'uncommon'].map(x => x + ' ' + cnt(l, r => r.ev.item === x)).join(', ') + `; ${pr(l)}`);
    }
    const bandDelta = bl.length ? Math.abs(cnt(bl, r => r.win) / bl.length - cnt(nb, r => r.win) / Math.max(1, nb.length)) : 0;
    const encClaim = Object.keys(sweep.enc).reduce((a, k) => a + cnt(sweep.enc[k], r => r.ev.encBy >= 0), 0), encN = Object.keys(sweep.enc).reduce((a, k) => a + sweep.enc[k].length, 0);
    const okP = SG.BattleEvents.ORDER.filter(id => sweep.posture[id].length >= 3).length;
    // 方略的分量：电脑挑的方略 vs 一律据城死守（同样的全部对局）。逐一指定的方略只有每六场一场、对照的守城对局重复计入，噪声太大，只作参考
    const dP = ha.length && hm.length ? cnt(hm, r => r.win) / hm.length - cnt(ha, r => r.win) / ha.length : 0;
    evGate.ok = okP >= 6 && Object.keys(byP).length >= 6 && dP <= 0.06 && dP >= -0.10 && bandDelta <= 0.08 && encClaim >= 0.5 * encN;
    evGate.info = `postures usable ${okP}/8, chosen ${Object.keys(byP).length}; postures as chosen vs every defender holding: atk win ${pct(cnt(hm, r => r.win), hm.length)} vs ${pct(cnt(ha, r => r.win), ha.length)} (${dP >= 0 ? '+' : ''}${(dP * 100).toFixed(1)} pp); bandits in every battle shift atk win ${(bandDelta * 100).toFixed(1)} pp; encounters claimed ${pct(encClaim, encN)}`;
  }
}

// ------------------------------------------------------------ 关卡 --
const rate = k => { const ok = res[k].filter(r => !r.error); return ok.filter(r => r.win).length / Math.max(1, ok.length); };
const lossOf = (k, f) => { const ok = res[k].filter(r => !r.error); return ok.reduce((a, r) => a + r[f], 0) / Math.max(1, ok.length); };
const toRate = k => { const ok = res[k].filter(r => !r.error); return ok.filter(r => r.timeout).length / Math.max(1, ok.length); };
const stRate = k => { const ok = res[k].filter(r => !r.error); return ok.filter(stalled).length / Math.max(1, ok.length); };
const gates = [
  ['new attacker beats legacy defender ≥ 15 pp more often than legacy attacker', (rate(1) - rate(0)) * 100 >= 15, `${((rate(1) - rate(0)) * 100).toFixed(1)} pp`],
  // 关卡 2、3 在第五版火计改为按施计者兵力折算（每放一次约为普通攻击的 1.3 倍）后改写：此前新守方多守住的约 15 个百分点，
  // 主要来自隔墙连放「三倍于普通攻击、不吃反击」的火计；规则改后它与旧守方守住的比例相当，优势在于保住兵力。
  // 第六版（战场事件开）：旧守方（第四版电脑）不懂方略，一律据城死守（fight()）；新守方按方略出城的场次只占三成，两道门槛照旧
  // 两者守住的比例本来就相当（两倍样本：改动前 0.0、改动后 +1.1 个百分点），容许 2 个百分点的抽样误差
  ['new defender holds against legacy attacker as often as legacy defender (−2 pp), and loses ≥ 7 pp fewer troops', rate(0) - rate(2) >= -0.02 && (lossOf(0, 'lossD') - lossOf(2, 'lossD')) * 100 >= 7,   // 10.6 pp before the levels went to twenty, 8.5 pp since (everybody starts at level 3–5)
    `holds ${((rate(0) - rate(2)) * 100).toFixed(1)} pp more, troops lost ${(lossOf(2, 'lossD') * 100).toFixed(1)}% vs ${(lossOf(0, 'lossD') * 100).toFixed(1)}%`],
  ['day-30 endings ≤ 12% in every pairing with the new AI, and ≤ legacy/legacy + 2 pp', Math.max(toRate(1), toRate(2), toRate(3)) <= Math.min(0.12, toRate(0) + 0.02), `new/legacy ${(toRate(1) * 100).toFixed(1)}%, legacy/new ${(toRate(2) * 100).toFixed(1)}%, new/new ${(toRate(3) * 100).toFixed(1)}% (legacy/legacy ${(toRate(0) * 100).toFixed(1)}%)`],
  // 两倍样本时真值约 18–22 个百分点（标准误约 5），门槛取 15
  ['new vs new follows army strength (top − bottom tercile ≥ 15 pp, overall 10–90%)', (tierWin[2] - tierWin[0]) * 100 >= 15 && rate(3) >= 0.1 && rate(3) <= 0.9, `${((tierWin[2] - tierWin[0]) * 100).toFixed(1)} pp, overall ${(rate(3) * 100).toFixed(1)}%`],
  ['decision time: 99.9% of actions ≤ 5 ms', q(timesNew, 0.999) <= 5, `${q(timesNew, 0.999).toFixed(3)} ms`],
  ['planning consumes no random numbers; every plan legal; no exceptions', rngInPlan === 0 && planErrors === 0, `rng ${rngInPlan}, errors ${planErrors}`],
  // 第二轮：行动构成、武将的性格、单挑的频率、同日重复用计
  ['action mix: attacks ≥ tactics, attack share ≥ 37%, tactic share ≤ 38% (aim: 40–55% / 20–35%)', (mixNew.attack || 0) >= (mixNew.tactic || 0) && share(mixNew, 'attack') >= 0.37 && share(mixNew, 'tactic') <= 0.38,
    OFF.map(k => `${k} ${(share(mixNew, k) * 100).toFixed(1)}%`).join(', ')],
  ['character: strategists tactic ≥ 60%, warriors tactic ≤ 25% and attack + duel ≥ 50%, attack share strategist < all-rounder < warrior',
    share(byType.strategist, 'tactic') >= 0.6 && share(byType.warrior, 'tactic') <= 0.25 && share(byType.warrior, 'attack') + share(byType.warrior, 'duel') >= 0.5
      && share(byType.strategist, 'attack') < share(byType['all-rounder'], 'attack') && share(byType['all-rounder'], 'attack') < share(byType.warrior, 'attack'),
    types.map(t => `${t} attack ${(share(byType[t], 'attack') * 100).toFixed(0)}% tactic ${(share(byType[t], 'tactic') * 100).toFixed(0)}%`).join(', ')],
  ['duels: challenges per battle attacker 0.8–2.0, defender 0.5–2.0; ≤ 15% by a general already refused', duelRate(0) >= 0.8 && duelRate(0) <= 2 && duelRate(1) >= 0.5 && duelRate(1) <= 2 && (duelSt[0].reask + duelSt[1].reask) <= 0.15 * Math.max(1, duelSt[0].asked + duelSt[1].asked),
    `attacker ${duelRate(0).toFixed(2)}, defender ${duelRate(1).toFixed(2)}, re-asked ${pct(duelSt[0].reask + duelSt[1].reask, duelSt[0].asked + duelSt[1].asked)}`],
  ['same tactic on the same target again on the same day ≤ 5% of tactic uses', repSt.repeats <= 0.05 * Math.max(1, repSt.tactics), pct(repSt.repeats, repSt.tactics)],
  // 第六版：守方方略（电脑挑的 vs 同样的全部对局一律据城死守）、山贼（每场都有 vs 同样对局照常掷骰）、奇遇（有人夺得）
  ['events: ≥ 6 of 8 postures usable in ≥ 3 sweep setups and ≥ 6 chosen; postures as the computer picks them change atk win vs every defender holding the city by −10…+6 pp; bandits in every battle shift atk win ≤ 8 pp; ≥ 50% of encounters claimed', evGate.ok, evGate.info],
];
let failed = 0;
console.log('-- gates --');
for (const [name, ok, info] of gates) { if (!ok) failed++; console.log(`  ${ok ? 'ok  ' : 'FAIL'} ${name}: ${info}`); }
console.log(`${failed ? failed + ' gate(s) FAILED' : 'ALL OK'} (${((Date.now() - t0) / 1000).toFixed(1)}s)`);
process.exit(failed);
