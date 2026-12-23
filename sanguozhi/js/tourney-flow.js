/* ============================================================================
   tourney-flow.js —— 武林大会的流程（design-v4/TOURNAMENT.md §3.4、§9、§12）
   把规则（SG.Tourney）、界面（SG.TourneyScreen）、单挑画面（SG.DuelGame）与万国擂台（SG.Stadium）串成一届大会：

     正月月初（strategy-screen.js run() 在本月消息、事件卡与自动存档之后调用 monthStart）
       英雄帖 → 选派武将（至多五人，各定「亲自 / 观战 / 自动」）→ 抽签 → 逐轮：
         电脑之间的场次当场模拟（切片，不卡画面）→ 签表 → 我方的场次（亲自出战 / 观战 = 进单挑画面，只看结果 = 模拟）
       → 季军战 → 夜间决赛（三局两胜）→ 颁奖 → 亚军 / 季军挑奖品 → 写回（SG.Tourney.apply）→ 战报
     「稍后」：案头留一张「武林大会」签条；本月结束前（beforeAI）必须办完。
     设置「武林大会 · 出战方式」：每次询问 / 自动派遣（推荐五人，全部自动）/ 只看结果。

   随机数：亲自出战与观战的单挑期间，主随机流 SG.Random 换成本场自己的种子流（与模拟同一条），打完换回——
   办不办、怎么打，都不改变战役此后的随机序列（TOURNAMENT §5.5）。

   SG.TourneyFlow：monthStart(ss) · beforeAI(ss) · open() · run(ss, opts) · jump(year?)（测试：跳到某年正月）· running
   ============================================================================ */
(function () {
  'use strict';
  const SG = (window.SG = window.SG || {});
  const G = () => SG.G, UI = () => SG.UI, TY = () => SG.Tourney, TS = () => SG.TourneyScreen, TD = () => SG.TourneyData;
  const esc = s => (SG.esc ? SG.esc(String(s)) : String(s));
  const on = () => !!(SG.Tourney && SG.Tourney.enabled !== false && SG.TourneyData && SG.TourneyScreen && SG.UI);
  const setting = () => { try { return (SG.UISettings && SG.UISettings.get('tourney.entry')) || 'ask'; } catch (e) { return 'ask'; } };
  const frame = () => (SG.frame ? SG.frame() : new Promise(r => requestAnimationFrame(r)));
  const wait = s => (SG.wait ? SG.wait(s) : new Promise(r => setTimeout(r, s * 1000)));

  const Flow = { running: false, ss: null, postponed: 0, last: null };

  // 有玩家可问：月末管线把正月的大会留给本流程（否则规则模块当场自动办完）
  function interactive(g) {
    return !!Flow.ss && !!g && g === G() && g.player >= 0 && !!g.playerFaction && g.playerFaction.alive && on();
  }

  // ================================================================ 小部件 ==
  function overlay(cls, html) {
    const host = document.getElementById('ui') || document.body;
    const d = document.createElement('div');
    d.className = cls;
    d.innerHTML = html || '';
    host.appendChild(d);
    return d;
  }
  let styled = false;
  function style() {
    if (styled) return;
    styled = true;
    const st = document.createElement('style');
    st.textContent = `
.sg-tny-montage{position:fixed;left:50%;top:38%;transform:translate(-50%,-50%);z-index:60;min-width:280px;max-width:86vw;padding:18px 26px;text-align:center;
  background:rgba(16, 41, 38, .96);border:2px solid #081d1b;border-radius:6px;box-shadow:0 8px 30px rgba(0,0,0,.45);color:#f6ecd6;font-size:18px;pointer-events:none}
.sg-tny-montage b{display:block;font-size:24px;letter-spacing:.2em;margin-bottom:6px;color:#7a1e2c}
.sg-tny-montage i{display:block;height:6px;margin-top:10px;background:rgba(150, 180, 160, .09);border-radius:3px;overflow:hidden;font-style:normal}
.sg-tny-montage i u{display:block;height:100%;width:0;background:#b8322a;text-decoration:none;transition:width .12s linear}
.sg-tny-duellabel{position:fixed;left:50%;top:15.5vh;transform:translateX(-50%);z-index:45;padding:3px 14px;border-radius:14px;white-space:nowrap;
  background:rgba(9, 25, 24, .62);color:#f3e7cc;font-size:14px;letter-spacing:.08em;pointer-events:none;text-shadow:0 1px 2px #000}
.sg-tny-duellabel b{color:#f0c85a;font-weight:600;margin:0 .4em}
.sg-tny-sum{line-height:1.75;font-size:16px}
.sg-tny-sum h4{margin:.5em 0 .15em;font-size:17px;color:#e8c45a;letter-spacing:.1em}
.sg-tny-sum .k{color:#d0b078}
.sg-tny-sum .inj{color:#ff9a84}
@media (max-height:480px){.sg-tny-montage{padding:10px 18px;font-size:15px}.sg-tny-montage b{font-size:19px}.sg-tny-duellabel{font-size:11px;top:19vh;padding:1px 10px}}
`;
    document.head.appendChild(st);
  }
  const cityName = (g, id) => (g.cities[id] ? g.cities[id].name : '');
  const facName = (g, f) => { const fac = g.factions[f]; if (!fac) return ''; const r = g.ruler(f); return r && r.name === fac.name ? fac.name + '军' : fac.name; };

  // 英雄帖与报名界面用的「赛前」视图（还没抽签）
  function preview(g) {
    const s = TY().state(g);
    let host = s.next && s.next.year === g.year ? s.next.host : -1, city = host >= 0 ? s.next.city : -1;
    if (host < 0 || !g.factions[host] || !g.factions[host].alive || !g.cities[city] || g.cities[city].owner !== host) {
      host = TY().pickHost(g);
      const c = host >= 0 ? TY().hostCity(g, host) : null;
      city = c ? c.id : -1;
    }
    let n = 0;
    for (const f of g.factions) if (f.alive) n += (f.id === g.player ? TY().defaultPick(g, f.id) : TY().aiPick(g, f.id)).length;
    let S = 8; while (S < n) S *= 2;
    return { preview: true, year: g.year, edition: (s.count | 0) + 1, host, city, S, n, round: 0, rounds: [{ name: '', matches: [] }], entrants: [], log: [] };
  }

  // ================================================================ 一局单挑（亲自出战 / 观战）==
  const FAMILY_OF = { han: 'hua', hua: 'hua', roman: 'roman', rome: 'roman', persia: 'persia', parthia: 'persia', india: 'indic', indic: 'indic', kushan: 'indic', nile: 'nile', kush: 'nile', egypt: 'nile', aksum: 'nile',
    arabia: 'arabia', arab: 'arabia', steppe: 'steppe', xiongnu: 'steppe', xianbei: 'steppe', oasis: 'oasis', north: 'north', celt: 'north', german: 'north', germanic: 'north', wa: 'wa', korea: 'han3', han3: 'han3', nanhai: 'nanhai', yue: 'nanhai', funan: 'nanhai' };
  const culOf = gen => { if (gen.culture) return gen.culture; try { return SG.WorldData && SG.WorldData.cultureOfGeneral ? SG.WorldData.cultureOfGeneral(gen.name) : undefined; } catch (e) { return undefined; } };
  // 这一场的时刻（§8.9）：首轮 10:00 → 四强 18:30；季军战同四强；决赛 20:00
  function hourOf(T, m) {
    const H = TD().HOURS, R = T.rounds.length;
    if (m.third) return H.last;
    if (m.round >= R - 1) return H.final;
    return H.first + (H.last - H.first) * (R > 2 ? m.round / (R - 2) : 1);
  }
  // 这一场身后的看台（§8.2）：决赛 = 主门，季军战 = 奖台，四强 = 低位种子的本系，其余 = 高位种子的本系（经典剧本各系轮流）
  function backdropOf(T, m) {
    if (m.third) return 'podium';
    if (m.round >= T.rounds.length - 1) return 'gate';
    const sd = TY().sides(m), who = m.round === T.rounds.length - 2 ? sd[1] : sd[0];
    const fam = FAMILY_OF[culOf(who.gen)] || null;
    const fams = TD().SLOTS.filter(s => s.family);
    let slot = fam && T.g.scenario !== 'classic' ? TD().slotOfFamily(fam) : null;
    if (!slot) slot = fams[(m.round * 5 + m.slot + (T.shown || 0)) % fams.length];
    const recent = T.backdrops || (T.backdrops = []);
    let guard = 0;
    while (recent.slice(-2).indexOf(slot.id) >= 0 && guard++ < 16) slot = fams[(fams.indexOf(slot) + 1) % fams.length];
    return slot.id;
  }
  async function playGame(T, m, side) {
    const g = T.g, sd = TY().sides(m), hi = sd[0], lo = sd[1];
    const fa = g.factions[hi.f] || {}, fb = g.factions[lo.f] || {};
    const k = SG.SeededRandom(TY().hash32(g.seed | 0, T.year, 'tourney', 'duel', m.id, m.games.length));
    const hour = hourOf(T, m), slot = backdropOf(T, m);
    (T.backdrops || (T.backdrops = [])).push(slot); T.shown = (T.shown | 0) + 1;
    const won = [0, 0];
    for (const x of m.games) won[x.w]++;
    style();
    const rn = m.third ? TY().roundName(T, 'third') : TY().roundName(T, m.round);
    const label = overlay('sg-tny-duellabel', esc(rn) + (m.bo > 1 ? ' · 第' + '一二三'[m.games.length] + '局<b>' + won[0] + ' : ' + won[1] + '</b>' : '') + ' · 种子 ' + hi.seed + ' 对 ' + lo.seed + ' · ' + esc(T.cityName) + '万国擂台');
    let res = null;
    const prev = SG.Random.swap ? SG.Random.swap(k.nextDouble) : null;
    try {
      if (SG.Clock && SG.Clock.set) SG.Clock.set(hour);
      const entrants = T.entrants;
      res = await SG.DuelGame.play({
        a: { gen: hi.gen, side: 0, color: fa.color, culture: culOf(hi.gen) },
        b: { gen: lo.gen, side: 1, color: fb.color, culture: culOf(lo.gen) },
        playerSide: side === 0 || side === 1 ? side : null, terrain: 'plain', mood: hour, aiKnow: T.aiKnow, mode: 'tourney',
        label: { round: rn, game: m.games.length + 1, score: won, seeds: [hi.seed, lo.seed] },
        stage: SG.Stadium && SG.Stadium.duelStage ? (scene, info) => SG.Stadium.duelStage(scene, Object.assign({}, info, {
          backdrop: slot, hour, host: T.host, hostColor: (g.factions[T.host] || {}).color, final: !m.third && m.round >= T.rounds.length - 1,
          factions: [...new Set(entrants.map(e => e.f))].map(f => ({ id: f, color: (g.factions[f] || {}).color || '#888', glyph: String((g.factions[f] || {}).name || '').charAt(0) })),
          sideF: [hi.f, lo.f], classic: g.scenario === 'classic', sponsor: T.sponsor === 'name' ? (g.factions[g.player] || {}).color : null,
        })) : undefined,
      });
    } catch (e) { console.error(e); res = null; }
    finally {
      if (prev && SG.Random.restore) SG.Random.restore(prev);
      try { if (SG.Clock && SG.Clock.restore) SG.Clock.restore(); } catch (e) { /* 无时钟 */ }
      label.remove();
    }
    if (!res) res = TY().simGame(T, m);
    else {
      res.played = side === 0 || side === 1;
      if (res.time === undefined) { const last = res.log && res.log.length ? res.log[res.log.length - 1] : null; res.time = last && last.t ? last.t : 0; }
      try { if (res.seenSteps && SG.Combos && typeof SG.Combos.markSeen === 'function') for (const n in res.seenSteps) SG.Combos.markSeen(g, n, res.seenSteps[n], true); } catch (e) { console.error(e); }
    }
    TY().recordGame(T, m, res);
    return res;
  }
  async function playMatch(T, m, side) {
    let guard = 0;
    while (!m.winner && guard++ < 5) {
      await playGame(T, m, side);
      if (!m.winner) {
        const sd = TY().sides(m), last = m.games[m.games.length - 1], won = [0, 0];
        for (const x of m.games) won[x.w]++;
        UI().banner('第' + '一二三'[m.games.length - 1] + '局 ' + sd[last.w].name + ' 胜', sd[0].name + ' ' + won[0] + ' : ' + won[1] + ' ' + sd[1].name, 1.8);
        await wait(2.0);
      }
    }
  }
  async function resultCard(T, m) {
    const g = T.g, w = m.winner, l = m.loser;
    if (!w || !l) return;
    const mineW = w.gen.faction === g.player, mineL = l.gen.faction === g.player;
    const rn = m.third ? TY().roundName(T, 'third') : TY().roundName(T, m.round);
    const inj = T.injuries.some(x => x.gen === l.gen && x.match === m.id);
    UI().banner(w.name + ' 胜', rn + ' · ' + m.how + (inj ? ' · ' + l.name + '负伤' : ''), 1.7);
    try { if (SG.UI.sfx) SG.UI.sfx(mineW ? 'ui-stamp' : 'ui-press-paper', 0.7); } catch (e) { /* 无声 */ }
    if (mineL && !mineW) UI().toast(esc(l.name) + ' 止步' + esc(rn) + '。', { seal: '武', seconds: 3 });
    await wait(1.8);
  }

  // 电脑之间（以及我方「自动」）的场次：逐场模拟，场间让出一帧
  async function simOthers(T, title) {
    const ms = TY().pending(T).filter(m => !TY().needsScreen(T, m));
    if (!ms.length) return 0;
    style();
    const box = overlay('sg-tny-montage', '<b>' + esc(title || '比试中') + '</b><span></span><i><u></u></i>');
    const span = box.querySelector('span'), bar = box.querySelector('u');
    let t0 = performance.now();
    try {
      for (let i = 0; i < ms.length; i++) {
        const m = ms[i];
        span.textContent = m.a.name + ' 对 ' + m.b.name + '（' + (i + 1) + ' / ' + ms.length + '）';
        bar.style.width = Math.round(100 * (i + 1) / ms.length) + '%';
        TY().simMatch(T, m);
        if (performance.now() - t0 > 10 || i === ms.length - 1) { await frame(); t0 = performance.now(); }
      }
      await wait(ms.length > 2 ? 0.35 : 0.15);
    } finally { box.remove(); }
    return ms.length;
  }
  const stageTitle = T => (T.round >= T.rounds.length - 1 ? (T.third && !T.third.winner ? TY().roundName(T, 'third') + ' · ' : '') + TY().roundName(T, T.round) : TY().roundName(T, T.round));
  // 季军战不在签表的轮次里：对阵卡用一份把最后一轮换成季军战的视图
  const thirdView = T => Object.assign({}, T, { rounds: T.rounds.slice(0, -1).concat([{ name: TY().roundName(T, 'third'), matches: [T.third] }]) });

  // ================================================================ 竞猜、赞助、挑奖品 ==
  async function askPredict(T) {
    if (T.predictAsked || T.predict || T.done) return;
    const players = T.rounds[T.round].matches.length * 2;
    if (players > TD().PREDICT.opensAt) return;
    T.predictAsked = true;
    const alive = T.entrants.filter(e => !e.out).sort((a, b) => a.seed - b.seed).slice(0, 8);
    if (alive.length < 2) return;
    const g = T.g;
    const items = alive.map(e => UI().item(e.name + (e.gen.faction === g.player ? '（我方）' : ''), '种子 ' + e.seed + ' · 武 ' + e.war, true, facName(g, e.f)));
    items.push(UI().item('不猜', '', true, '看看热闹'));
    const i = await UI().choose('竞猜：谁将夺魁？', items, '猜中得 ' + TD().PREDICT.gold + ' 金' + (SG.Engage && SG.Engage.enabled !== false ? '、声望 +' + TD().PREDICT.prestige : '') + '。押下便不能改。');
    if (i >= 0 && i < alive.length) { TY().predict(T, alive[i].name); UI().toast('押 ' + esc(alive[i].name) + ' 夺魁。', { seal: '猜', seconds: 2.5 }); }
  }
  async function askSponsor(T) {
    const g = T.g;
    if (T.host < 0 || g.player < 0 || !(SG.Engage && SG.Engage.enabled !== false)) return;
    const cap = SG.Engage.capitalOf ? SG.Engage.capitalOf(g.player) : null;
    const tiers = TD().SPONSOR.filter(s => cap && cap.gold >= s.gold + 200);
    if (!tiers.length) return;
    const items = tiers.map(s => UI().item(s.name + '（' + s.gold + ' 金）', '声望 +' + s.prestige, true, s.relation && T.host !== g.player ? '与主办的关系 +' + s.relation : s.banners ? '擂台上挂起我方的旗' : ''));
    items.push(UI().item('不赞助', '', true, ''));
    const i = await UI().choose('赞助本届大会？', items, cap.name + ' 现有 ' + cap.gold + ' 金。');
    if (i >= 0 && i < tiers.length && TY().sponsor(T, tiers[i].id)) UI().toast('赞助大会：' + esc(tiers[i].name) + '，声望 +' + tiers[i].prestige + '。', { seal: '助', seconds: 3 });
  }
  async function claimPrizes(T) {
    const g = T.g;
    for (const rw of TY().rewards(T)) {
      if (!rw.prize || rw.prize.kind !== 'offers' || rw.gen.faction !== g.player || rw.prize.ids.length < 2) continue;
      const info = id => { try { const it = SG.Items.get(id); return { name: SG.Items.displayName ? SG.Items.displayName(it) : it.name, slot: (UI().SLOT_ZH && UI().SLOT_ZH[it.slot]) || it.slot, desc: it.desc || it.note || '' }; } catch (e) { return { name: String(id), slot: '', desc: '' }; } };
      const items = rw.prize.ids.map(id => { const it = info(id); return UI().item(it.name, it.slot, true, it.desc); });
      const i = await UI().choose((rw.place === 2 ? '亚军' : '季军') + ' ' + rw.name + '：三件任选其一', items, '没选的两件留在大会。');
      if (i >= 0) TY().claim(T, rw.place, rw.prize.ids[i]);
    }
  }
  function summaryHtml(T) {
    const g = T.g, top = TY().podium(T), rws = TY().rewards(T);
    const L = [];
    if (T.cancelled) return '<div class="sg-tny-sum">应者寥寥，本届武林大会停办。</div>';
    const itemName = id => { try { const it = SG.Items.get(id); return it ? (SG.Items.displayName ? SG.Items.displayName(it) : it.name) : String(id); } catch (e) { return String(id); } };
    L.push('<h4>名次</h4>' + top.map((e, i) => '<div><span class="k">' + ['冠军', '亚军', '季军'][i] + '</span>　<b>' + esc(e.name) + '</b>（' + esc(facName(g, e.f)) + '）' + (() => { const r = rws[i]; if (!r) return ''; const bits = ['+' + r.gold + ' 金']; if (r.prize && r.prize.kind === 'skill') bits.push('武林秘传「' + esc(r.prize.name) + '」'); else if (r.given) bits.push('「' + esc(itemName(r.given)) + '」' + (r.equipped ? '（已佩）' : '')); return '　' + bits.join(' · '); })() + '</div>').join(''));
    const mine = T.entrants.filter(e => e.gen.faction === g.player);
    if (mine.length) {
      L.push('<h4>我方</h4>' + mine.map(e => { const p = top.indexOf(e); const where = p >= 0 ? ['夺魁', '亚军', '季军'][p] : e.out === 4 ? '第四名' : e.out ? '止步' + (TD().ROUND_NAMES[e.out] || (e.out > 32 ? TD().ROUND_NAMES.first : e.out + ' 强')) : '—'; const inj = T.injuries.find(x => x.gen === e.gen); return '<div><b>' + esc(e.name) + '</b>　' + e.wins + ' 胜 · ' + where + (inj ? ' · <span class="inj">负伤 ' + inj.months + ' 月</span>' : '') + '</div>'; }).join(''));
    }
    const notes = [];
    if (T.upset) notes.push('最大冷门：' + esc(T.upset.w) + ' 胜 ' + esc(T.upset.l) + '（单挑武力低 ' + T.upset.gap + '）');
    if (T.predict) notes.push('竞猜 ' + esc(T.predict) + '：' + (T.predictHit ? '猜中，得 ' + TD().PREDICT.gold + ' 金' : '未中'));
    if (T.relic) notes.push(esc(top[0].name) + ' 三度夺魁，获赐金刚杵');
    const others = T.injuries.filter(x => x.gen.faction !== g.player).length;
    if (others) notes.push('另有 ' + others + ' 名别家武将在擂台上负伤');
    if (notes.length) L.push('<h4>花絮</h4>' + notes.map(s => '<div>' + s + '</div>').join(''));
    return '<div class="sg-tny-sum">' + L.join('') + '</div>';
  }

  // ================================================================ 一届大会 ==
  async function autoRest(T) {
    let guard = 0;
    while (!T.done && guard++ < 40) { await simOthers(T, stageTitle(T)); for (const m of TY().pending(T)) TY().simMatch(T, m); if (!TY().advance(T)) break; }
  }
  // opts.forced：本月将尽，不能再「稍后」
  async function run(ss, opts) {
    opts = opts || {};
    const g = G();
    if (Flow.running || !on() || !TY().due(g)) return false;
    Flow.running = true;
    Flow.ss = ss || Flow.ss;
    style();
    let T = null;
    try {
      const mode = setting();
      const pre = preview(g);
      let entries;                                   // undefined = 推荐五人全部自动；null = 不参加
      let quiet = mode === 'result';
      if (mode === 'ask') {
        let a = await TS().announce(pre);
        if (a === 'later' && opts.forced) a = (await UI().confirm('本月将尽，武林大会不能再等。', '选派武将', '不参加')) ? 'enter' : 'skip';
        if (a === 'later') { Flow.postponed = g.year; return false; }
        if (a === 'skip') { entries = null; quiet = true; }
        else {
          for (;;) {
            const e = await TS().entry(pre);
            if (e === 'later' && !opts.forced) { Flow.postponed = g.year; return false; }
            if (e && e !== 'later') { entries = e; break; }
            if (await UI().confirm('不派人参加本届武林大会？', '不参加', '再想想')) { entries = null; quiet = true; break; }
          }
        }
      } else {
        const picks = TY().defaultPick(g, g.player);
        entries = picks.map(x => ({ gen: x, mode: 'auto' }));
        entries.allAuto = true;
      }
      T = Flow.last = TY().start(g, entries);
      if (T.cancelled) { TY().apply(T); await UI().notice('武林大会', summaryHtml(T)); return true; }
      const hands = !!entries && !entries.allAuto && entries.some(e => e.mode !== 'auto');
      if (!hands) {
        // 全部自动 / 不参加 / 只看结果：一路模拟到底
        await autoRest(T);
        if (!quiet && T.entrants.some(e => e.gen.faction === g.player)) { try { await TS().podium(T); } catch (e) { console.error(e); } }
      } else {
        if (mode === 'ask') await askSponsor(T);
        let guard = 0;
        while (!T.done && guard++ < 60) {
          await simOthers(T, stageTitle(T));
          await askPredict(T);
          const R = T.rounds.length, fin = T.rounds[R - 1].matches[0];
          // 决赛没有我方的人：问一声要不要看
          if (T.round === R - 1 && fin.a && fin.b && !fin.winner && !TY().needsScreen(T, fin) && !fin.asked) {
            fin.asked = true;
            if (await UI().confirm('决赛：' + fin.a.name + ' 对 ' + fin.b.name + '（三局两胜，夜战）。', '观战', '只看结果')) fin.watch = true;
            continue;
          }
          const mine = TY().pending(T).filter(m => TY().needsScreen(T, m));
          if (!mine.length) { if (!TY().advance(T)) break; continue; }
          const m = mine[0];
          let choice = null;
          if (m.third) choice = await TS().match(null, thirdView(T));
          else {
            choice = await TS().bracket(T, { round: T.round });
            if (!choice) choice = await TS().match(null, T);
          }
          if (choice === 'play' || choice === 'watch') {
            let side = null;
            if (choice === 'play') { side = TY().playerSide(T, m); if (side === null) { const sd = TY().sides(m); side = sd[0].gen.faction === g.player ? 0 : sd[1].gen.faction === g.player ? 1 : null; } }
            await playMatch(T, m, side);
          } else TY().simMatch(T, m);
          await resultCard(T, m);
        }
        if (!T.done) await autoRest(T);
        try { await TS().bracket(T, { round: T.round }); } catch (e) { console.error(e); }
        try { await TS().podium(T); } catch (e) { console.error(e); }
        await claimPrizes(T);
      }
      TY().apply(T);
      await UI().notice('第' + T.edition + '届武林大会 · ' + T.cityName, summaryHtml(T), { width: 620 });
      // 奖品的「获得宝物」当场展示（不等到下个月初）
      try { if (Flow.ss && typeof Flow.ss.itemReveals === 'function') await Flow.ss.itemReveals(); } catch (e) { console.error(e); }
      return true;
    } catch (e) {
      console.error(e);
      // 出了岔子也要把这一届结清（不让它挂在月历上）
      try { if (!T) T = TY().start(g, undefined); if (!T.applied) TY().apply(T); } catch (e2) { console.error(e2); }
      return false;
    } finally {
      Flow.running = false;
      try { if (Flow.ss) { if (SG.Game && SG.Game.map && SG.Game.map.refresh) SG.Game.map.refresh(G()); Flow.ss.refreshAll(); } } catch (e) { /* 忽略 */ }
    }
  }

  // 月初（本月消息之后）：正月且还没办 → 开始；玩家说「稍后」的那一年不再自动弹
  async function monthStart(ss) {
    Flow.ss = ss || Flow.ss;
    if (!on()) return;
    const g = G();
    if (!TY().due(g) || Flow.postponed === g.year) return;
    await run(ss, {});
  }
  // 玩家按下「结束本月」之后、电脑行动之前：正月的大会还挂着就在这里办完
  async function beforeAI(ss) {
    Flow.ss = ss || Flow.ss;
    while (Flow.running) await frame();            // 从案头打开的那一届还在进行：等它办完再让电脑行动
    if (!on() || !TY().due(G())) return;
    await run(ss, { forced: true });
  }
  // 案头的签条：按一条指令的规矩办（期间外壳不接受别的指令）
  function open() {
    if (Flow.running) return;
    Flow.postponed = 0;
    const ss = Flow.ss || (SG.Game && SG.Game.strategy) || null;
    Flow.ss = ss;
    if (ss && typeof ss.do === 'function') ss.do(() => run(ss, {})); else run(ss, {});
  }
  // 测试 / 演示：把日历拨到某年正月（缺省 = 首届那一年），大会待办
  function jump(year) {
    const g = G();
    g.year = year || Math.max(g.year, TY().firstYear(g)); g.month = 1;
    const s = TY().state(g);
    s.held = g.year - 1; s.next = null; Flow.postponed = 0;
    return g.year;
  }

  Object.assign(Flow, { monthStart, beforeAI, open, run, jump, preview, interactive, summaryHtml, hourOf, backdropOf });
  SG.TourneyFlow = Flow;
  if (SG.Tourney) SG.Tourney.interactive = interactive;

  // 案头的签条（SG.Shell.agendaSources）：正月待办；十二月预告
  function agenda(g) {
    if (!on() || !g || g.player < 0) return null;
    const s = g.tourney;
    if (TY().due(g) && !Flow.running) {
      const p = preview(g);
      return { id: 't-tourney', pri: 1, cls: 'hot', icon: 'tourney', title: '武林大会', line: '本月于' + cityName(g, p.city) + '举行 · 选派至多 ' + TD().MAX_PER_FACTION + ' 人', go: '选将', open };
    }
    if (s && s.next && s.next.year === g.year + 1 && g.month === TD().ANNOUNCE_MONTH) return { id: 't-tourney-soon', pri: 5, cls: 'jade', icon: 'tourney', title: '英雄帖', line: '明年正月 · ' + cityName(g, s.next.city) + ' · ' + facName(g, s.next.host) + '主办', go: '英雄榜', open() { try { TS().hall(); } catch (e) { /* 忽略 */ } } };
    return null;
  }
  function hookShell() { if (SG.Shell && SG.Shell.agendaSources && SG.Shell.agendaSources.indexOf(agenda) < 0) SG.Shell.agendaSources.push(agenda); }
  hookShell();
  if (typeof document !== 'undefined') document.addEventListener('DOMContentLoaded', hookShell);
})();
