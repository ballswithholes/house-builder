'use strict';
/* ==========================================================================
   三国志-霸王的世界 · 单挑模式（第七版）· 画面（SG.FightMode）

   独立的格斗模式：标题画面的「单挑模式」或游戏中「菜单 → 单挑模式」随时进入 → 选将（四人）→ 选对手与难度 → 开战（三局两胜）
   → 再战 / 换将 / 退出。每人的出招表随时可看（选将画面、暂停菜单）。游戏里原有的单挑不受影响。
   规则在 js/fight-core.js（SG.Fight），招式在 js/fight-chars.js（SG.FightChars）；这里只管画面、输入与声音：
     · 场地：水墨山水（js/duel-ink.js 的 SG.DuelInk.stage），人物：js/figure.js 的武将（描线 2D 画风，SG.DuelStyle）
     · 动作：每招的 anim [片段, 判定时刻, 结尾] —— 起手映射到片段开头到判定时刻，判定与收招映射到之后；黄忠的箭换成弓
     · 界面：体力（墨笔一道）、气（三格朱印）、计时、回合、连击、喊字（毛笔书写，SG.Brush）
   操作（键盘）：←→ / A D 移动（双击前 = 跑，双击后 = 后跳步），↑ / W 跳（轻点 = 小跳），↓ / S 蹲；按住后方 = 防（后下 = 蹲防）；
     J 轻 · K 中 · L 重；J+K 翻滚；贴身 前 / 后 + L 投；U / I / O 一键放第一、二式必杀与超必杀；Esc 暂停（出招表 / 退出）
   公开接口
     SG.FightMode.open(opts?) → Promise   opts { fromTitle, p1: 角色 id, p2, level: 0.3 | 0.6 | 0.9 }（结束时 resolve）
     SG.FightMode.moveList(charId) → Promise   出招表窗口
     SG.FightMode.active   当前的对战（测试：.sim、.advance(n)）
     SG.FightMode.manualClock   测试：true 时不随主循环走，由 active.advance(n) 逐帧推进
   ========================================================================== */
(function () {
  const SG = (window.SG = window.SG || {});
  const esc = s => (SG.esc ? SG.esc(s) : String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c])));
  const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
  const sfx = (n, v) => { try { if (SG.Sfx && SG.Sfx.play) SG.Sfx.play(n, v); } catch (e) { /* 无声音 */ } };
  // 对战里的声音：按场上位置左右声像（js/fight-sfx.js）
  const fsx = (n, v, x) => { if (SG.FightSfx) SG.FightSfx.play(n, v, x); else sfx(n, v); };
  const LEVELS = [{ id: 0.3, name: '易' }, { id: 0.6, name: '中' }, { id: 0.9, name: '难' }];
  const COLORS = ['#2f6e4a', '#8a2a24'];

  // ================================================================ 样式 --
  const CSS = `
.fm-root{position:fixed;inset:0;z-index:210;}
html.sg-fm-on #ui,html.sg-fm-on .sg-title,html.sg-fm-on .sg-toasts{visibility:hidden}
.fm-root{color:var(--ink-ink,#1E1A19);font-family:var(--f-body);user-select:none;-webkit-user-select:none}
.fm-root .fm-brush{font-family:var(--f-brush)}
.fm-page{position:absolute;inset:0;display:flex;flex-direction:column;align-items:center;justify-content:safe center;gap:1rem;padding:1.2rem;overflow-y:auto;box-sizing:border-box;
  background:radial-gradient(120% 90% at 50% 40%,#F3EBD9 0%,#EFE6D2 55%,#D9CBAD 100%)}
.fm-page::before{content:"";position:absolute;left:0;right:0;bottom:0;height:38%;pointer-events:none;opacity:.5;
  background:radial-gradient(60% 50% at 18% 100%,rgba(30,26,25,.22),transparent 70%),radial-gradient(50% 45% at 72% 100%,rgba(30,26,25,.16),transparent 70%)}
.fm-h1{font-family:var(--f-brush);font-size:clamp(2.2rem,5vw,3.6rem);letter-spacing:.18em;margin:0;line-height:1}
.fm-sub{font-size:1rem;color:#4b3b38;letter-spacing:.06em;text-align:center;max-width:46rem}
.fm-cards{display:flex;gap:1rem;flex-wrap:wrap;justify-content:center;max-width:min(80rem,100%)}
.fm-card{position:relative;box-sizing:border-box;width:16.5rem;padding:.8rem .9rem .9rem;border-radius:3px;cursor:pointer;background:rgba(255,250,238,.55);
  box-shadow:0 0 0 1px rgba(30,26,25,.35),0 8px 18px -10px rgba(30,26,25,.5);transition:transform .15s,box-shadow .15s;display:flex;flex-direction:column;gap:.45rem}
.fm-card:hover,.fm-card.is-focus{transform:translateY(-3px);box-shadow:0 0 0 2px #1E1A19,0 12px 22px -10px rgba(30,26,25,.55)}
.fm-card.is-p1{box-shadow:0 0 0 3px #B8392A,0 12px 22px -10px rgba(30,26,25,.55)}
.fm-card.is-p2{box-shadow:0 0 0 3px #1E1A19,0 12px 22px -10px rgba(30,26,25,.55)}
.fm-card .fm-pic{align-self:center;width:clamp(5.5rem,17vh,9rem);height:clamp(5.5rem,17vh,9rem)}
.fm-card .fm-pic>.sg-portrait{width:100%!important;height:100%!important}
.fm-card .fm-nm{font-family:var(--f-brush);font-size:1.9rem;text-align:center;line-height:1.1}
.fm-card .fm-kind{text-align:center;font-size:.92rem;color:#8e2c20;letter-spacing:.1em}
.fm-card .fm-st{display:grid;grid-template-columns:2.2em 1fr 2.2em;align-items:center;gap:.15rem .4rem;font-size:.9rem}
.fm-card .fm-st i{display:block;height:.5rem;background:linear-gradient(90deg,#1E1A19,#3a3331 90%,rgba(58,51,49,.3));border-radius:0 40% 40% 0/0 50% 50% 0}
.fm-card .fm-st b{font-weight:600;text-align:right;font-variant-numeric:tabular-nums}
.fm-card .fm-bl{font-size:.86rem;line-height:1.45;color:#3a3331;display:-webkit-box;-webkit-line-clamp:4;-webkit-box-orient:vertical;overflow:hidden}
.fm-seal{position:absolute;top:.5rem;right:.5rem;width:2rem;height:2rem;display:grid;place-items:center;font-family:var(--f-brush);font-size:1.25rem;color:#EFE6D2;background:#B8392A;border-radius:2px}
.fm-seal.p2{background:#1E1A19}
.fm-row{display:flex;gap:.7rem;align-items:center;flex-wrap:wrap;justify-content:center}
.fm-btn{font:inherit;font-size:1.05rem;padding:.5rem 1.3rem;border-radius:2px;border:0;cursor:pointer;background:rgba(30,26,25,.08);color:#1E1A19;box-shadow:inset 0 0 0 1px rgba(30,26,25,.45)}
.fm-btn:hover,.fm-btn:focus-visible{background:rgba(30,26,25,.16);outline:none}
.fm-btn.is-main{background:#B8392A;color:#F6EFDF;box-shadow:none;font-family:var(--f-brush);font-size:1.35rem;letter-spacing:.2em;padding:.45rem 1.8rem}
.fm-btn.is-on{background:#1E1A19;color:#EFE6D2}
.fm-btn[disabled]{opacity:.78;filter:saturate(.35);cursor:default}
.fm-hint{font-size:.88rem;color:#5b4c46}
/* 出招表 */
.fm-ml{position:absolute;inset:0;z-index:5;display:flex;align-items:center;justify-content:center;background:rgba(30,26,25,.45)}
.fm-ml-box{width:min(58rem,calc(100vw - 1.5rem));max-height:calc(100vh - 1.5rem);overflow:auto;padding:1.1rem 1.4rem 1.3rem;border-radius:3px;
  background:#EFE6D2 linear-gradient(180deg,#F4ECDB,#E8DCC0);box-shadow:0 0 0 1.5px #1E1A19,0 0 0 6px #EFE6D2,0 0 0 7px rgba(30,26,25,.5),0 22px 50px -18px rgba(30,26,25,.7)}
.fm-ml-hd{display:flex;align-items:baseline;gap:1rem;flex-wrap:wrap}
.fm-ml-hd .fm-nm{font-family:var(--f-brush);font-size:2.2rem}
.fm-ml-hd .fm-kind{color:#8e2c20;letter-spacing:.1em}
.fm-ml-tabs{margin-left:auto;display:flex;gap:.4rem}
.fm-ml h3{font-family:var(--f-brush);font-weight:400;font-size:1.35rem;margin:1rem 0 .35rem;padding-bottom:.2rem;border-bottom:1px solid rgba(30,26,25,.35)}
.fm-ml table{width:100%;border-collapse:collapse;font-size:.95rem}
.fm-ml td{padding:.32rem .4rem;vertical-align:top;border-bottom:1px dashed rgba(30,26,25,.18)}
.fm-ml td.c{white-space:nowrap;font-family:var(--f-num);font-size:1.05rem;color:#1E1A19;width:9.5rem}
.fm-ml td.n{white-space:nowrap;font-weight:600;width:8rem}
.fm-ml td.k{white-space:nowrap;color:#8e2c20;width:3.2rem;text-align:center}
.fm-ml td.d{color:#3a3331}
.fm-ml .fm-bl{color:#3a3331;line-height:1.55;margin:.3rem 0 0}
.fm-key{display:inline-block;min-width:1.4em;padding:0 .3em;margin:0 .08em;text-align:center;border-radius:2px;background:#1E1A19;color:#EFE6D2;font-size:.85em;line-height:1.5}
/* 对战界面 */
.fm-hud{position:absolute;inset:0;pointer-events:none}
.fm-top{position:absolute;left:1rem;right:1rem;top:.7rem;display:grid;grid-template-columns:1fr auto 1fr;gap:1rem;align-items:start}
.fm-side{display:flex;gap:.6rem;align-items:flex-start}
.fm-side.r{flex-direction:row-reverse;text-align:right}
.fm-side .fm-av{width:4.4rem;height:4.4rem;flex:none}
.fm-side .fm-av>.sg-portrait{width:100%!important;height:100%!important}
.fm-side .fm-info{flex:1;min-width:0}
.fm-side .fm-name{font-family:var(--f-brush);font-size:1.6rem;line-height:1.1;color:#1E1A19;text-shadow:0 0 .3em #EFE6D2,0 0 .6em #EFE6D2}
.fm-hp{position:relative;height:1.15rem;margin-top:.25rem;background:rgba(30,26,25,.14);border-radius:2px;overflow:hidden}
.fm-hp i{position:absolute;top:0;bottom:0;left:0;border-radius:0 40% 40% 0/0 50% 50% 0}
.fm-side.r .fm-hp i{left:auto;right:0;border-radius:40% 0 0 40%/50% 0 0 50%}
.fm-hp .tr{background:#B8392A;transition:width .5s ease-out .25s}
.fm-hp .fl{background:linear-gradient(90deg,#1E1A19,#3a3331 92%,rgba(58,51,49,.4))}
.fm-side.r .fm-hp .fl{background:linear-gradient(270deg,#1E1A19,#3a3331 92%,rgba(58,51,49,.4))}
.fm-hp.low .fl{background:#8e2c20}
.fm-wins{display:flex;gap:.3rem;margin-top:.3rem}
.fm-side.r .fm-wins{justify-content:flex-end}
.fm-wins b{width:1.05rem;height:1.05rem;border-radius:2px;box-shadow:inset 0 0 0 1.5px #1E1A19}
.fm-wins b.on{background:#B8392A;box-shadow:none}
.fm-timer{width:4.2rem;height:4.2rem;border-radius:50%;display:grid;place-items:center;background:#1E1A19;color:#EFE6D2;font-family:var(--f-num);font-size:1.9rem;font-variant-numeric:tabular-nums;box-shadow:0 0 0 3px #EFE6D2,0 0 0 4px rgba(30,26,25,.5)}
.fm-bot{position:absolute;left:1rem;right:1rem;bottom:.8rem;display:flex;justify-content:space-between;align-items:flex-end}
.fm-gauge{display:flex;gap:.35rem;align-items:center}
.fm-gauge.r{flex-direction:row-reverse}
.fm-gauge .stk{width:1.7rem;height:1.7rem;display:grid;place-items:center;font-family:var(--f-brush);font-size:1.05rem;color:#EFE6D2;background:rgba(30,26,25,.25);border-radius:2px}
.fm-gauge .stk.on{background:#B8392A}
.fm-gauge .bar{width:7rem;height:.55rem;background:rgba(30,26,25,.18);border-radius:2px;overflow:hidden}
.fm-gauge .bar i{display:block;height:100%;width:0;background:#B8392A}
.fm-gauge .lb{font-family:var(--f-brush);font-size:1.05rem;color:#1E1A19;text-shadow:0 0 .3em #EFE6D2}
.fm-combo{position:absolute;top:28%;font-family:var(--f-brush);color:#1E1A19;text-shadow:0 0 .2em #EFE6D2,0 0 .5em #EFE6D2,0 0 .8em #EFE6D2;opacity:0;transition:opacity .25s}
.fm-combo.l{left:4%}.fm-combo.r{right:4%;text-align:right}
.fm-combo.on{opacity:1}
.fm-combo b{display:block;font-size:3.4rem;line-height:1;color:#B8392A}
.fm-combo span{font-size:1.3rem}
.fm-combo small{display:block;font-family:var(--f-num);font-size:1rem}
.fm-ann{position:absolute;left:0;right:0;top:36%;text-align:center;font-family:var(--f-brush);font-size:clamp(3rem,8vw,6rem);line-height:1;color:#1E1A19;
  text-shadow:0 0 .06em #EFE6D2,0 0 .2em #EFE6D2,0 0 .45em rgba(239,230,210,.95);opacity:0;transition:opacity .2s}
.fm-ann.on{opacity:1}
.fm-ann.red{color:#B8392A}
.fm-ann small{display:block;font-size:.32em;margin-top:.4em;color:#3a3331}
.fm-flash{position:absolute;inset:0;background:radial-gradient(70% 60% at 50% 45%,rgba(30,26,25,.1),rgba(30,26,25,.55));opacity:0;transition:opacity .12s}
.fm-flash.on{opacity:1}
.fm-cut{position:absolute;left:0;right:0;top:56%;text-align:center;font-family:var(--f-brush);font-size:clamp(2rem,5vw,3.4rem);color:#EFE6D2;opacity:0;transition:opacity .15s;
  text-shadow:0 0 .1em #1E1A19,0 0 .3em rgba(184,57,42,.7)}
.fm-cut.on{opacity:1}
.fm-help{position:absolute;left:50%;bottom:.8rem;transform:translateX(-50%);font-size:.8rem;color:#3a3331;text-shadow:0 0 .4em #EFE6D2;white-space:nowrap}
.fm-pause{position:absolute;inset:0;display:flex;align-items:center;justify-content:center;background:rgba(30,26,25,.4);pointer-events:auto}
.fm-pause .box{display:flex;flex-direction:column;gap:.6rem;padding:1.4rem 2rem;border-radius:3px;background:#EFE6D2;box-shadow:0 0 0 1.5px #1E1A19,0 0 0 6px #EFE6D2,0 0 0 7px rgba(30,26,25,.5)}
.fm-pause h2{font-family:var(--f-brush);font-weight:400;font-size:2rem;margin:0 0 .4rem;text-align:center;letter-spacing:.2em}
@media (max-width:720px){.fm-card{width:calc(50vw - 1.5rem)}.fm-card .fm-pic{width:6rem;height:6rem}.fm-card .fm-bl{display:none}.fm-side .fm-av{width:3rem;height:3rem}.fm-help{display:none}}
`;
  let cssDone = false;
  function injectCss() { if (cssDone) return; cssDone = true; const st = document.createElement('style'); st.id = 'fm-css'; st.textContent = CSS; document.head.appendChild(st); }
  function el(tag, cls, html, parent) { const e = document.createElement(tag); if (cls) e.className = cls; if (html != null) e.innerHTML = html; if (parent) parent.appendChild(e); return e; }
  const portrait = (name, size) => { try { return SG.Portrait ? SG.Portrait.el({ name, war: 80, intel: 80, pol: 60 }, { size }) : el('div', '', esc(name.charAt(0))); } catch (e) { return el('div', '', esc(name.charAt(0))); } };
  function genOf(ch) {
    // 游戏中（有局面）用该武将的实际能力与装备；标题画面进来用角色的设定
    const G = SG.G;
    const g = G && G.generals ? G.generals.find(x => x.name === ch.name) : null;
    return g || { name: ch.name, war: ch.war, intel: ch.intel, pol: 60 };
  }
  function modsOf(gen, foe) {
    try { if (SG.G && SG.DuelGame && SG.DuelGame.duelModsOf) { const d = SG.DuelGame.duelModsOf(gen, foe); return { dmg: d.dmg || 0, hp: d.hp || 0, guard: d.guard || 0, weaponKey: d.weapon ? String(d.weapon.key || d.weapon).replace('*', '') : '' }; } } catch (e) { /* 没有装备 */ }
    return null;
  }

  // ================================================================ 出招表 --
  const KEYS = { L: 'J', M: 'K', H: 'L', S1: 'U', S2: 'I', S3: 'O' };
  const key = k => '<span class="fm-key">' + k + '</span>';
  function btnText(btns) { return btns.map(b => key(KEYS[b])).join(btns.length > 1 ? '/' : ''); }
  function moveListHTML(ch) {
    const FC = SG.FightChars, cmd = FC.cmdText;
    let h = '<div class="fm-ml-hd"><span class="fm-nm">' + esc(ch.name) + '</span><span class="fm-kind">' + esc(ch.kindName) + '</span>'
      + '<span>武 ' + ch.war + ' · 智 ' + ch.intel + '</span></div><p class="fm-bl">' + esc(ch.blurb) + '</p>';
    h += '<h3>必杀技 · 超必杀</h3><table>';
    for (const s of ch.specials) {
      h += '<tr><td class="n">' + esc(s.name) + (s.super ? '（超必杀）' : '') + '</td><td class="c">' + (s.air ? '空中 ' : '') + cmd(s.cmd) + ' + ' + btnText(s.btns) + '</td>'
        + '<td class="k">' + (s.key ? key(KEYS[s.key]) : '') + '</td><td class="d">' + esc(s.desc) + '</td></tr>';
    }
    h += '</table><p class="fm-hint">指令按人物朝右时写（朝左时左右反过来）。' + key('U') + ' ' + key('I') + ' ' + key('O') + ' 是简易键：一键放出标着的那一式（学招用）。超必杀花一格气。</p>';
    h += '<h3>普通技</h3><table>';
    const N = [['5L', '轻'], ['5M', '中'], ['5H', '重'], ['2L', '↓ + 轻'], ['2M', '↓ + 中'], ['2H', '↓ + 重'], ['6M', '→ + 中'], ['jL', '空中 轻'], ['jM', '空中 中'], ['jH', '空中 重']];
    const keyOf = s => s.replace('轻', key('J')).replace('中', key('K')).replace('重', key('L'));
    for (const [id, label] of N) {
      const m = ch.moves[id]; if (!m) continue;
      const h0 = m.hits[0] || {};
      const note = [h0.guard === 'low' ? '下段（须蹲防）' : h0.guard === 'high' ? '中段（须站防）' : '', h0.launch ? '挑空' : '', m.armor ? '霸体' : '', h0.type === 'magic' ? '术法' : ''].filter(Boolean).join(' · ');
      h += '<tr><td class="n">' + esc(m.name) + '</td><td class="c">' + keyOf(label) + '</td><td class="k"></td><td class="d">' + esc(note) + '</td></tr>';
    }
    h += '</table><h3>连段</h3><table>';
    for (const c of ch.combos) h += '<tr><td class="n">' + esc(c.name) + '</td><td class="c">' + esc(c.keys).replace(/(\d+)/g, m => cmd(m)) + '</td><td class="k"></td><td class="d">' + esc(c.note) + '</td></tr>';
    h += '</table><h3>通用</h3><table>'
      + '<tr><td class="n">移动 / 跑</td><td class="c">← → （双击 → 跑）</td><td class="k"></td><td class="d">双击 ← 后跳步（起手无敌）</td></tr>'
      + '<tr><td class="n">跳</td><td class="c">↑ （轻点 = 小跳）</td><td class="k"></td><td class="d">跳攻是中段：蹲防挡不住</td></tr>'
      + '<tr><td class="n">防御</td><td class="c">按住 ← / ↙</td><td class="k"></td><td class="d">站防挡中段与跳攻，蹲防挡下段</td></tr>'
      + '<tr><td class="n">翻滚</td><td class="c">' + key('J') + '+' + key('K') + '（← 后滚）</td><td class="k"></td><td class="d">滚过刀枪与飞行物，但会被投</td></tr>'
      + '<tr><td class="n">投</td><td class="c">贴身 → / ← + ' + key('L') + '</td><td class="k"></td><td class="d">对方同时按 → / ← + ' + key('L') + ' 可拆</td></tr>'
      + '<tr><td class="n">防御中翻滚 / 反击</td><td class="c">防住时 ' + key('J') + '+' + key('K') + ' / ' + key('K') + '+' + key('L') + '</td><td class="k"></td><td class="d">各花一格气，逃出被压制的局面</td></tr>'
      + '<tr><td class="n">目押连段</td><td class="c">一招做完再按下一招</td><td class="k"></td><td class="d">招式不能中途取消；轻 / 中普通技打中后对手一时动不了，正好接下一招</td></tr>'
      + '<tr><td class="n">挑空追击</td><td class="c">挑起之后</td><td class="k"></td><td class="d">空中的人还能打几下，打得越多越难再接</td></tr>'
      + '</table><p class="fm-hint">伤害：刀枪看武力（攻与防），术法看智力，弓箭取两者之半；装备的伤害、体力、格挡也算。暂停：' + key('Esc') + '</p>';
    return h;
  }
  function moveList(chId, parent) {
    injectCss();
    const FC = SG.FightChars;
    let cur = FC.byId[chId] || FC.list[0];
    return new Promise(resolve => {
      const host = parent || document.body;
      const ml = el('div', 'fm-ml' + (parent ? '' : ' fm-root'), null, host);
      if (!parent) ml.style.position = 'fixed';
      const box = el('div', 'fm-ml-box', null, ml);
      const draw = () => {
        box.innerHTML = moveListHTML(cur);
        const tabs = el('div', 'fm-ml-tabs', null, box.querySelector('.fm-ml-hd'));
        for (const c of FC.list) { const b = el('button', 'fm-btn' + (c === cur ? ' is-on' : ''), esc(c.name), tabs); b.onclick = () => { cur = c; draw(); }; }
        const close = el('button', 'fm-btn is-main', '返回', el('div', 'fm-row', null, box)); close.style.marginTop = '1rem';
        close.onclick = done; close.focus({ preventScroll: true }); box.scrollTop = 0;
      };
      const onKey = e => { if (e.key === 'Escape' || e.key === 'Enter') { e.preventDefault(); e.stopPropagation(); done(); } };
      function done() { window.removeEventListener('keydown', onKey, true); ml.remove(); resolve(); }
      window.addEventListener('keydown', onKey, true);
      ml.addEventListener('pointerdown', e => { if (e.target === ml) done(); });
      draw();
    });
  }

  // ================================================================ 选将 --
  function selectScreen(root, prev) {
    const FC = SG.FightChars;
    return new Promise(resolve => {
      const pg = el('div', 'fm-page', null, root);
      el('h1', 'fm-h1', '单挑模式', pg);
      const sub = el('div', 'fm-sub', '', pg);
      const cards = el('div', 'fm-cards', null, pg);
      const st = { step: 0, p1: prev && prev.p1 || null, p2: null, level: prev && prev.level || 0.6, focus: 0 };
      const cardEls = FC.list.map((c, i) => {
        const cd = el('div', 'fm-card', null, cards);
        cd.tabIndex = 0;
        const pic = el('div', 'fm-pic', null, cd); pic.appendChild(portrait(c.name, 144));
        el('div', 'fm-nm', esc(c.name), cd);
        el('div', 'fm-kind', esc(c.kindName), cd);
        const g = genOf(c);
        el('div', 'fm-st', '<span>武</span><i style="width:' + clamp(g.war, 0, 100) + '%"></i><b>' + g.war + '</b><span>智</span><i style="width:' + clamp(g.intel, 0, 100) + '%"></i><b>' + g.intel + '</b>', cd);
        el('div', 'fm-bl', esc(c.blurb), cd);
        cd.onclick = () => choose(i);
        cd.onpointerenter = () => setFocus(i);
        return cd;
      });
      const lv = el('div', 'fm-row', '<span class="fm-hint">电脑：</span>', pg);
      const lvBtns = LEVELS.map(L => { const b = el('button', 'fm-btn', L.name, lv); b.onclick = () => { st.level = L.id; paint(); }; return b; });
      const row = el('div', 'fm-row', null, pg);
      const bML = el('button', 'fm-btn', '出招表（M）', row);
      const bBack = el('button', 'fm-btn', '返回（Esc）', row);
      const bGo = el('button', 'fm-btn is-main', '开战', row);
      el('div', 'fm-hint', '← → 选将 · Enter 确定 · M 出招表 · Esc 返回', pg);
      function setFocus(i) { st.focus = i; paint(); }
      function choose(i) {
        if (st.step === 0) { st.p1 = FC.list[i]; st.step = 1; st.focus = (i + 1) % FC.list.length; sfx('ui-month'); }
        else { st.p2 = FC.list[i]; sfx('ui-month'); }
        paint();
      }
      function paint() {
        sub.textContent = st.step === 0 ? '先选你的武将（四人各一种打法：猛将、智将、弓将、力士）' : '再选对手（电脑），然后开战';
        cardEls.forEach((cd, i) => {
          const c = FC.list[i];
          cd.classList.toggle('is-focus', i === st.focus);
          cd.classList.toggle('is-p1', st.p1 === c);
          cd.classList.toggle('is-p2', st.p2 === c);
          cd.querySelectorAll('.fm-seal').forEach(x => x.remove());
          if (st.p1 === c) el('div', 'fm-seal', '我', cd);
          if (st.p2 === c) el('div', 'fm-seal p2', '敌', cd);
        });
        lvBtns.forEach((b, i) => b.classList.toggle('is-on', LEVELS[i].id === st.level));
        bGo.disabled = !(st.p1 && st.p2);
        bBack.textContent = st.step === 1 ? '重选（Esc）' : '返回（Esc）';
      }
      const finish = v => { window.removeEventListener('keydown', onKey, true); pg.remove(); resolve(v); };
      bGo.onclick = () => { if (st.p1 && st.p2) finish({ p1: st.p1, p2: st.p2, level: st.level }); };
      bBack.onclick = () => { if (st.step === 1) { st.step = 0; st.p1 = null; st.p2 = null; paint(); } else finish(null); };
      bML.onclick = () => moveList(FC.list[st.focus].id, root);
      const onKey = e => {
        if (root.querySelector('.fm-ml')) return;
        const k = e.key;
        if (k === 'ArrowRight' || k === 'd') { setFocus((st.focus + 1) % FC.list.length); }
        else if (k === 'ArrowLeft' || k === 'a') { setFocus((st.focus + FC.list.length - 1) % FC.list.length); }
        else if (k === 'Enter' || k === ' ') { if (st.p1 && st.p2 && st.step === 1 && FC.list[st.focus] === st.p2) bGo.click(); else choose(st.focus); }
        else if (k === 'm' || k === 'M') bML.click();
        else if (k === 'Escape') bBack.click();
        else return;
        e.preventDefault(); e.stopPropagation();
      };
      window.addEventListener('keydown', onKey, true);
      if (st.p1) { st.step = 1; }
      paint();
    });
  }

  // ================================================================ 输入 --
  class Keys {
    constructor() {
      this.down = new Set(); this.edge = new Set();
      this.onDown = e => {
        if (e.ctrlKey || e.metaKey || e.altKey) return;
        const c = e.code;
        if (!KEYMAP[c]) return;
        e.preventDefault(); e.stopPropagation();
        if (!this.down.has(c)) this.edge.add(c);
        this.down.add(c);
      };
      this.onUp = e => { const c = e.code; if (!KEYMAP[c]) return; e.preventDefault(); e.stopPropagation(); this.down.delete(c); };
      this.onBlur = () => this.down.clear();
      window.addEventListener('keydown', this.onDown, true);
      window.addEventListener('keyup', this.onUp, true);
      window.addEventListener('blur', this.onBlur);
    }
    dispose() { window.removeEventListener('keydown', this.onDown, true); window.removeEventListener('keyup', this.onUp, true); window.removeEventListener('blur', this.onBlur); }
    has(a) { for (const c of this.down) if (KEYMAP[c] === a) return true; return false; }
    hit(a) { for (const c of this.edge) if (KEYMAP[c] === a) return true; return false; }
    // 本帧的输入（绝对方向：4 = 画面左）
    frame() {
      const L = this.has('left'), R = this.has('right'), U = this.has('up'), D = this.has('down');
      const x = (R ? 1 : 0) - (L ? 1 : 0), y = (U ? 1 : 0) - (D ? 1 : 0);
      const dir = 5 + x + 3 * y;
      const o = { dir, L: this.hit('L'), M: this.hit('M'), H: this.hit('H'), S1: this.hit('S1'), S2: this.hit('S2'), S3: this.hit('S3'), hL: this.has('L'), hM: this.has('M'), hH: this.has('H'), esc: this.hit('esc') };
      this.edge.clear();
      return o;
    }
  }
  const KEYMAP = { ArrowLeft: 'left', KeyA: 'left', ArrowRight: 'right', KeyD: 'right', ArrowUp: 'up', KeyW: 'up', ArrowDown: 'down', KeyS: 'down',
    KeyJ: 'L', KeyK: 'M', KeyL: 'H', KeyU: 'S1', KeyI: 'S2', KeyO: 'S3', Escape: 'esc' };

  // ================================================================ 对战画面 --
  const WASH = { guan: 'rgba(46,125,91,0.6)', zhuge: 'rgba(80,110,140,0.55)', huang: 'rgba(184,57,42,0.5)', xu: 'rgba(96,74,52,0.6)' };
  // 蹲：下半身用自定的蹲姿（屈膝、压低重心），上半身再前倾一点（见 pose()）
  const LOW_POSE = { lower: 'fmCrouch', lowerT: 0 };
  let crouchDefined = false, CROUCH_Q = null;
  function defineCrouch() {
    if (crouchDefined || !SG.Figure || !SG.Figure.defineClip) return;
    crouchDefined = true;
    const K = { hip: [0, -0.6, -0.06], pel: [0, 0, 0], tL: [-98, 0, 14], kL: 142, fL: [44, 0, 0], tR: [-60, 0, -12], kR: 135, fR: [72, 0, 0] };
    SG.Figure.defineClip('fmCrouch', 1, true, '单挑模式：蹲（只取下半身）', { _: () => [[0, K], [1, K]] });
    CROUCH_Q = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(1, 0, 0), 0.5);
  }
  function circleTex(soft) {
    const c = document.createElement('canvas'); c.width = c.height = 64;
    const g = c.getContext('2d'), gr = g.createRadialGradient(32, 32, 0, 32, 32, 32);
    gr.addColorStop(0, 'rgba(255,255,255,1)'); gr.addColorStop(soft ? 0.35 : 0.6, 'rgba(255,255,255,' + (soft ? 0.6 : 0.9) + ')'); gr.addColorStop(1, 'rgba(255,255,255,0)');
    g.fillStyle = gr; g.fillRect(0, 0, 64, 64);
    return new THREE.CanvasTexture(c);
  }
  class Fight {
    constructor(root, cfg, done) {
      this.root = root; this.cfg = cfg; this.done = done;
      const genA = genOf(cfg.p1), genB = genOf(cfg.p2);
      this.genA = genA; this.genB = genB;
      this.sim = new SG.Fight.Sim(cfg.p1, cfg.p2, { genA, genB, modsA: modsOf(genA, genB), modsB: modsOf(genB, genA) });
      this.ai = new SG.Fight.AI(this.sim, 1, { level: cfg.level, seed: (Date.now() & 0xffff) + 1 });
      this.keys = new Keys();
      this.acc = 0; this.t = 0; this.paused = false; this.shake = 0; this.over = false;
      this.buildScene();
      this.buildHud();
      this.screen = { scene: this.scene, camera: this.camera, update: dt => this.update(dt), resize: (w, h) => this.resize(w, h), inkParams: { amount: 0, grain: 0.05, vignette: 0.12 } };
      SG.Gfx.pushScreen(this.screen);
      this.resize(SG.Gfx.width, SG.Gfx.height);
      fsx('fm-drum', 0.8);
      FightMode.active = this;
    }
    buildScene() {
      defineCrouch();
      const scene = this.scene = new THREE.Scene();
      this.camera = new THREE.PerspectiveCamera(18, 16 / 9, 0.5, 400);
      const moods = ['day', 'dusk', 'moon'];
      const mood = moods[(this.cfg.p1.name.charCodeAt(0) + this.cfg.p2.name.charCodeAt(0)) % 3];
      const MO = (SG.DuelInk && SG.DuelInk.MOODS[mood]) || { hemiS: '#f6efe0', hemiG: '#8f8270', hemiI: 0.62, key: '#fff3dc', keyI: 0.95, rim: '#ffffff', rimI: 0.35 };
      try { this.stage = SG.DuelInk ? SG.DuelInk.stage(scene, { kind: 'plain', mood, seed: 7 + this.cfg.p1.name.charCodeAt(0), colA: COLORS[0], colB: COLORS[1], glyphA: this.cfg.p1.name.charAt(0), glyphB: this.cfg.p2.name.charAt(0) }) : null; } catch (e) { console.error(e); this.stage = null; }
      const hemi = new THREE.HemisphereLight(new THREE.Color(MO.hemiS), new THREE.Color(MO.hemiG), Math.PI * MO.hemiI);
      const key = new THREE.DirectionalLight(new THREE.Color(MO.key), Math.PI * MO.keyI);
      key.position.set(-5, 10, 8); key.castShadow = true; key.shadow.mapSize.set(1024, 1024);
      const sc = key.shadow.camera; sc.left = -9; sc.right = 9; sc.top = 6; sc.bottom = -2; sc.near = 1; sc.far = 40;
      const rim = new THREE.DirectionalLight(new THREE.Color(MO.rim), Math.PI * MO.rimI);
      rim.position.set(4, 5, -8);
      scene.add(hemi, key, key.target, rim, rim.target);
      if (this.stage && this.stage.initMood) this.stage.initMood({ hemi, key, rim });
      // 两名武将
      this.views = this.sim.f.map((f, i) => {
        const gen = i === 0 ? this.genA : this.genB;
        const fig = SG.Figure.general(gen, { lod: 'high', color: COLORS[i], shadow: true });
        const holder = new THREE.Group(); holder.add(fig.root);
        fig.root.rotation.y = Math.PI / 2 - 0.42;
        scene.add(holder);
        try { if (SG.DuelStyle) SG.DuelStyle.styleFigure(fig, 'ink2d'); } catch (e) { /* 原样 */ }
        const v = { f, fig, holder, clip: 'duelIdle', t: 0, prev: null, blendT: 0, weapon: fig.weaponInfo && fig.weaponInfo.id, bow: false, walkPh: 0 };
        return v;
      });
      if (this.stage) this.stage.fighters = this.views.map(v => ({ f: v.f, root: v.holder }));
      // 特效：火花（加色）、墨点（正常混合）、飞行物
      this.texSoft = circleTex(true);
      this.sparks = []; this.inks = [];
      for (let i = 0; i < 48; i++) {
        const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: this.texSoft, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, fog: false }));
        s.visible = false; s.renderOrder = 20; scene.add(s); this.sparks.push({ s, life: 0, t: 1, vx: 0, vy: 0 });
      }
      for (let i = 0; i < 40; i++) {
        const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: this.texSoft, color: 0x1e1a19, transparent: true, depthWrite: false, fog: false }));
        s.visible = false; s.renderOrder = 19; scene.add(s); this.inks.push({ s, life: 0, t: 1, vx: 0, vy: 0 });
      }
      this.projViews = new Map();
    }
    buildHud() {
      const hud = this.hud = el('div', 'fm-hud', null, this.root);
      const top = el('div', 'fm-top', null, hud);
      const side = (i) => {
        const s = el('div', 'fm-side' + (i ? ' r' : ''), null, top);
        const av = el('div', 'fm-av', null, s); av.appendChild(portrait(this.sim.f[i].ch.name, 72));
        const info = el('div', 'fm-info', null, s);
        el('div', 'fm-name', esc(this.sim.f[i].ch.name) + (i === 1 ? ' <small style="font-size:.55em">（电脑）</small>' : ''), info);
        const hp = el('div', 'fm-hp', '<i class="tr" style="width:100%"></i><i class="fl" style="width:100%"></i>', info);
        const wins = el('div', 'fm-wins', '<b></b><b></b>', info);
        return { hp, tr: hp.querySelector('.tr'), fl: hp.querySelector('.fl'), wins };
      };
      this.hs = [side(0), null, null];
      this.timerEl = el('div', 'fm-timer', '60', top);
      top.appendChild(this.timerEl);
      this.hs[1] = side(1);
      top.insertBefore(this.timerEl, top.children[1]);
      const bot = el('div', 'fm-bot', null, hud);
      this.gs = [0, 1].map(i => {
        const g = el('div', 'fm-gauge' + (i ? ' r' : ''), null, bot);
        el('span', 'lb', '气', g);
        const stk = [0, 1, 2].map(() => el('span', 'stk', '', g));
        const bar = el('span', 'bar', '<i></i>', g);
        return { stk, fill: bar.querySelector('i') };
      });
      this.combos = [0, 1].map(i => el('div', 'fm-combo ' + (i ? 'r' : 'l'), '', hud));
      this.ann = el('div', 'fm-ann', '', hud);
      this.flashEl = el('div', 'fm-flash', '', hud);
      this.cut = el('div', 'fm-cut', '', hud);
      el('div', 'fm-help', '移动 ← → · 跳 ↑ · 蹲 ↓ · 防：按住后方 · 轻 J 中 K 重 L · 翻滚 J+K · 简易必杀 U I O · 暂停 Esc', hud);
    }
    resize(w, h) { this.camera.aspect = w / Math.max(1, h); this.camera.updateProjectionMatrix(); }
    announce(text, sub, red, ms) {
      const a = this.ann;
      a.className = 'fm-ann' + (red ? ' red' : '');
      a.innerHTML = esc(text) + (sub ? '<small>' + esc(sub) + '</small>' : '');
      void a.offsetWidth; a.classList.add('on');
      try { if (SG.Brush) SG.Brush.write(a); } catch (e) { /* 忽略 */ }
      clearTimeout(this._annT);
      this._annT = setTimeout(() => a.classList.remove('on'), ms || 1200);
    }
    // 逐帧（主循环调用）
    update(dt) {
      if (this.over) return;
      dt = Math.min(dt, 0.1);
      if (!FightMode.manualClock && !this.paused) {
        this.acc += dt;
        let n = 0;
        while (this.acc >= 1 / 60 && n < 5) { this.acc -= 1 / 60; this.tick(); n++; }
      } else if (!FightMode.manualClock) this.keys.frame();
      this.t += dt;
      this.alpha = FightMode.manualClock || this.paused ? 1 : clamp(this.acc * 60, 0, 1);
      this.render(dt);
    }
    advance(n) { for (let i = 0; i < (n || 1); i++) this.tick(); this.alpha = 1; this.render(1 / 60); }
    tick() {
      const inp = this.keys.frame();
      if (inp.esc) { this.pause(); return; }
      const sim = this.sim;
      for (const f of sim.f) { f.px = f.x; f.py = f.y; }
      for (const p of sim.projs) { p.px = p.x; p.py = p.y; }
      const pIn = FightMode.auto ? (this.aiA || (this.aiA = new SG.Fight.AI(sim, 0, { level: 0.6, seed: 5 }))).input() : inp;
      sim.step(pIn, this.ai.input());
      for (const e of sim.events) this.onEvent(e);
      if (sim.result && !this.endAt) { this.endAt = this.t + 2.2; }
    }
    onEvent(e) {
      const sim = this.sim;
      switch (e.type) {
        case 'round': this.announce('第' + '一二三四五'.charAt(e.round - 1) + '回合', null, false, 1100); break;
        case 'fight': this.announce('开　战', null, true, 800); fsx('fm-drum', 0.9); break;
        case 'hit': {
          const big = e.heavy || e.launch || e.kd;
          this.spark(e.x, e.y, e.type === 'hit' ? (e.proj ? '#ffe0a0' : '#fff2d0') : '#ffffff', big ? 16 : 9, big ? 3.2 : 2.2);
          this.splat(e.x, e.y, big ? 10 : 5);
          SG.FightFx.impact(this, e.x, e.y, { big, red: e.counter || e.kind === 'super' });
          {
            // 受击姿势按挨的是哪儿、轻重选：重 → 整个人被掀开；打在头上 → 后仰；其余 → 弓身（蹲着挨打 → 膝一软，见 pose）
            const vv = this.views[e.who], vf = sim.f[e.who];
            vv.react = { clip: big || (e.dmg || 0) >= 80 ? 'hitHeavy' : e.y >= 1.45 + (vf.y || 0) ? 'hitHi' : 'hitMid', stun0: Math.max(1, vf.stun || 1) };
            vv.recoil = Math.max(vv.recoil || 0, big ? 0.22 : (e.dmg || 0) >= 45 ? 0.13 : 0.08);
            vv.shakeA = big ? 0.05 : 0.032;
          }
          this.shake = Math.max(this.shake, big ? 0.16 : e.counter ? 0.1 : 0.045);
          {
            const d = e.dmg || 0, heavy = big || d >= 80;
            fsx(heavy ? 'fm-hit-h' : d >= 45 ? 'fm-hit-m' : 'fm-hit-l', heavy ? 1 : 0.85, e.x);
            if (!e.proj && e.dtype === 'phys' && d >= 35) fsx('fm-slash', 0.55, e.x);
            if (e.counter) fsx('fm-counter', 0.6, e.x);
          }
          this.showCombo(e.by, sim.f[e.who]);
          break;
        }
        case 'block': this.spark(e.x, e.y, '#cfe6ff', 6, 1.6); SG.FightFx.impact(this, e.x, e.y, { guard: true }); this.shake = Math.max(this.shake, 0.025); this.views[e.who].recoil = Math.max(this.views[e.who].recoil || 0, 0.05); if (e.by != null && !e.proj) this.views[e.by].recoil = Math.max(this.views[e.by].recoil || 0, 0.035); fsx('fm-block', e.proj ? 0.55 : 0.75, e.x); break;
        case 'armor': this.spark(e.x, e.y, '#ffb070', 8, 1.8); fsx('fm-block', 0.7, e.x); fsx('fm-hit-m', 0.5, e.x); break;
        case 'throw': case 'grab': this.splat(e.x, e.y, 12); this.shake = Math.max(this.shake, 0.12); fsx('fm-grab', 0.9, e.x); fsx('fm-hit-m', 0.6, e.x); break;
        case 'tech': this.spark(sim.f[e.who].x, 1.1, '#ffffff', 10, 2); fsx('fm-block', 0.7, sim.f[e.who].x); break;
        case 'crush': this.announce('破　防', null, true, 700); sfx('guardCrush', 0.9); break;
        case 'super': {
          const f = sim.f[e.who]; this.superWho = e.who; this.shake = Math.max(this.shake, 0.08);
          this.flashEl.classList.add('on'); this.cut.textContent = e.name; this.cut.classList.add('on');
          try { if (SG.Brush) SG.Brush.write(this.cut); } catch (er) { /* 忽略 */ }
          setTimeout(() => { this.flashEl.classList.remove('on'); this.cut.classList.remove('on'); }, 560);
          this.spark(f.x, 1.3, '#ffd27a', 20, 2.6); fsx('fm-super', 1, f.x);
          break;
        }
        case 'move': {
          // 出手的风声：按招的轻重；拉弓的招先听到弓弦声；投 / 抓不出风声
          const f = sim.f[e.who], m = f.mv;
          if (!m || m.kind === 'throw') break;
          if (m.bowAnim) { fsx('fm-bow-draw', 0.6, f.x); break; }
          if (m.proj || (m.hits[0] && m.hits[0].grab)) break;
          const d = m.hits.reduce((a, h) => Math.max(a, h.dmg || 0), 0);
          fsx(m.kind !== 'normal' || d >= 70 ? 'fm-whoosh-h' : d >= 40 ? 'fm-whoosh-m' : 'fm-whoosh-l', 0.8, f.x);
          break;
        }
        case 'proj': {
          const x = e.x, k = e.kind === 'pillar' ? 'fm-seal' : e.fx === 'arrow' || e.fx === 'bigArrow' ? 'fm-arrow' : e.fx === 'blade' ? 'fm-blade-qi' : 'fm-wind';
          fsx(k, e.fx === 'storm' || e.fx === 'bigArrow' ? 1 : 0.8, x);
          break;
        }
        case 'jump': fsx('fm-jump', 0.6, sim.f[e.who].x); break;
        case 'land': fsx('fm-land', 0.6, sim.f[e.who].x); break;
        case 'roll': case 'backdash': fsx('fm-step', 0.7, sim.f[e.who].x); break;
        case 'down': fsx('fm-slam', 0.75, sim.f[e.who].x); this.shake = Math.max(this.shake, 0.06); break;
        case 'projClash': SG.FightFx.burst(this, e.x, e.y, 'clash'); fsx('fm-clash', 0.9, e.x); break;
        case 'gc': this.announce('防反', null, true, 600); break;
        case 'buff': this.spark(sim.f[e.who].x, 1.2, '#ff9060', 16, 2.2); break;
        case 'ko': this.announce('胜　负', null, true, 1500); fsx('fm-ko', 1); this.shake = 0.15; break;
        case 'roundEnd': {
          const w = e.winner;
          setTimeout(() => this.announce(w < 0 ? '平　手' : (sim.f[w].ch.name + ' 胜'), e.kind === 'time' ? '时间到' : null, false, 1600), 900);
          break;
        }
        case 'end': {
          const win = e.winner === 0;
          setTimeout(() => sfx(win ? 'win' : 'lose', 0.8), 400);
          break;
        }
        default: break;
      }
    }
    showCombo(idx, victim) {
      const el2 = this.combos[idx], n = victim.combo;
      if (n >= 2) {
        el2.innerHTML = '<b>' + n + '</b><span>连击</span><small>' + Math.round(victim.comboDmg || 0) + '</small>';
        el2.classList.add('on');
        clearTimeout(el2._t); el2._t = setTimeout(() => el2.classList.remove('on'), 1100);
      }
    }
    spark(x, y, color, n, speed) {
      const c = new THREE.Color(color);
      for (let i = 0; i < n; i++) {
        const p = this.sparks.find(q => q.t >= 1); if (!p) return;
        const a = Math.random() * Math.PI * 2, v = speed * (0.4 + Math.random() * 0.8);
        p.s.visible = true; p.s.material.color.copy(c); p.s.position.set(x, y, 0.3); p.t = 0; p.life = 0.22 + Math.random() * 0.2;
        p.vx = Math.cos(a) * v; p.vy = Math.sin(a) * v; p.size = 0.12 + Math.random() * 0.12;
      }
    }
    splat(x, y, n) {
      for (let i = 0; i < n; i++) {
        const p = this.inks.find(q => q.t >= 1); if (!p) return;
        const a = Math.random() * Math.PI * 2, v = 1.2 + Math.random() * 2.2;
        p.s.visible = true; p.s.position.set(x + (Math.random() - 0.5) * 0.2, y + (Math.random() - 0.5) * 0.3, 0.25); p.t = 0; p.life = 0.35 + Math.random() * 0.3;
        p.vx = Math.cos(a) * v; p.vy = Math.sin(a) * v * 0.7; p.size = 0.07 + Math.random() * 0.12;
      }
    }
    // ---------------------------------------------------------- 画 --
    render(dt) {
      const sim = this.sim, al = this.alpha == null ? 1 : this.alpha;
      for (const f of sim.f) {
        const ok = f.px != null && Math.abs(f.x - f.px) < 1;
        f.rx = ok ? f.px + (f.x - f.px) * al : f.x; f.ry = ok ? f.py + (f.y - f.py) * al : f.y;
      }
      for (const p of sim.projs) { p.rx = p.px != null ? p.px + (p.x - p.px) * al : p.x; p.ry = p.py != null ? p.py + (p.y - p.py) * al : p.y; }
      for (const v of this.views) this.pose(v, dt);
      this.drawProjs(dt);
      for (const L of [this.sparks, this.inks]) for (const p of L) {
        if (p.t >= 1) continue;
        p.t = Math.min(1, p.t + dt / p.life);
        p.s.position.x += p.vx * dt; p.s.position.y += p.vy * dt; p.vy -= 3 * dt;
        const k = 1 - p.t; p.s.scale.setScalar(p.size * (L === this.inks ? 1 + p.t : 1)); p.s.material.opacity = L === this.inks ? 0.85 * k : k;
        if (p.t >= 1) p.s.visible = false;
      }
      // 镜头：两人之间，按两人的距离拉远
      const [a, b] = sim.f;
      const mid = (a.rx + b.rx) / 2, sep = Math.abs(a.rx - b.rx);
      const aspect = this.camera.aspect || 1.78, tanV = Math.tan(this.camera.fov * Math.PI / 360);
      const distH = (sep + 2.6) / (2 * tanV * aspect), distV = 3.4 / (2 * tanV);
      let dist = Math.max(distV, distH), cx = mid, camK = 1;
      // 超必杀定格：镜头推近出招的人
      if (sim.flash > 0 && this.superWho != null) { cx = sim.f[this.superWho].rx * 0.8 + mid * 0.2; dist *= 0.68; camK = 3; }
      this.camX = this.camX == null ? cx : this.camX + (cx - this.camX) * Math.min(1, dt * 6 * camK);
      this.camD = this.camD == null ? dist : this.camD + (dist - this.camD) * Math.min(1, dt * 4 * camK);
      this.shake = Math.max(0, this.shake - dt * 0.6);
      const s = this.shake, jy = Math.max(a.ry, b.ry) * 0.35;
      // 震屏：衰减的正弦，不是每帧随机跳
      this.camera.position.set(this.camX + Math.sin(this.t * 63) * s * 0.6, 1.35 + jy + Math.cos(this.t * 51) * s * 0.5, this.camD);
      this.camera.lookAt(this.camX, 1.05 + jy, 0);
      if (this.stage && this.stage.update) this.stage.update(this.t);
      // 界面
      for (let i = 0; i < 2; i++) {
        const f = sim.f[i], H = this.hs[i], k = clamp(f.hp / f.hpMax, 0, 1);
        H.fl.style.width = (k * 100).toFixed(1) + '%';
        if (f.state !== 'hit' && f.state !== 'launch') H.tr.style.width = (k * 100).toFixed(1) + '%';
        H.hp.classList.toggle('low', k < 0.25);
        H.wins.children[0].classList.toggle('on', sim.wins[i] >= 1); H.wins.children[1].classList.toggle('on', sim.wins[i] >= 2);
        const G = this.gs[i], stocks = Math.floor(f.gauge / 1000);
        G.stk.forEach((x, j) => x.classList.toggle('on', j < stocks));
        G.fill.style.width = stocks >= 3 ? '100%' : ((f.gauge % 1000) / 10).toFixed(0) + '%';
      }
      this.timerEl.textContent = Math.ceil(sim.timer / 60);
      if (sim.result && this.endAt && this.t >= this.endAt && !this.over) this.finish();
    }
    // 刀光：每一下判定开始时盖一弯墨（抓、投、飞行物不画）
    slashes(v, f) {
      const m = f.mv;
      if (!m || f.state !== 'move' || m.kind === 'throw') { v.slashMv = null; return; }
      if (v.slashMv !== m || f.mf < (v.slashMf || 0)) { v.slashMv = m; v.slashDone = new Set(); }
      v.slashMf = f.mf;
      m.hits.forEach((h, i) => {
        if (h.grab || h.proj || v.slashDone.has(i) || f.mf < h.f0 || f.mf > h.f1 + 2) return;
        v.slashDone.add(i);
        const b = f.world(h.box), y = f.y || 0;
        const kind = h.launch ? 'rise' : (h.guard === 'high' || h.guard === 'low') ? 'down' : null;
        SG.FightFx.slash(this, f, [b[0], b[1] + y, b[2], b[3] + y], { kind, wash: WASH[f.ch.id], life: h.dmg >= 80 ? 0.3 : 0.24 });
      });
    }
    // 一名武将这一帧的动作
    pose(v, dt) {
      const f = v.f, fig = v.fig, sim = this.sim;
      // 帧间插值：画面在上一帧与这一帧之间按剩余时间取中间值（60 帧逻辑在任何刷新率下都顺）
      const al = sim.hitstop > 0 ? 0 : this.alpha;
      let clip = 'duelIdle', t = (this.t * 0.9) % 1.8, opts = null, bow = false, blendS = 0.06;
      const st = f.state, m = f.mv;
      if (st === 'hit' && (v.lastSt !== 'hit' || f.stun > (v.lastStun || 0))) v.hitAge = v.lastSt === 'hit' ? 0.05 : 0; else v.hitAge = (v.hitAge || 0) + dt;
      v.lastSt = st; v.lastStun = f.stun;
      if (m && (st === 'move' || st === 'jump' || st === 'throw')) {
        const A = m.anim || ['light1', 0.2, 0.42], total = m.s + m.a + m.r, mf = (st === 'throw' ? f.sf : f.mf) + al;
        clip = A[0]; blendS = 0.04;
        // 起手加速挥向出招点（先慢后快），判定帧正好到出招姿势，收招减速回位
        if (mf < m.s) { const u = clamp(mf / Math.max(1, m.s), 0, 1); t = A[1] * (0.15 + 0.85 * u * u); }
        else if (mf < m.s + m.a && m.a <= 8) t = A[1] + 0.03 * clamp((mf - m.s) / m.a, 0, 1);
        else { const u = clamp((mf - m.s - (m.a <= 8 ? m.a : 0)) / Math.max(1, total - m.s - (m.a <= 8 ? m.a : 0)), 0, 1); t = A[1] + 0.03 + (A[2] - A[1] - 0.03) * (1 - (1 - u) * (1 - u)); }
        if (m.crouch) opts = LOW_POSE;
        if (st === 'jump') opts = { lower: 'jump', lowerT: 0.45 };
        bow = !!m.bowAnim;
      } else switch (st) {
        case 'crouch': clip = 'block'; t = 0.3; opts = LOW_POSE; blendS = 0.05; break;
        case 'walk': {
          const back = (f.vx * f.face) < 0;
          if (f.guardPose) { clip = 'block'; t = 0.3; break; }
          v.walkPh += Math.abs(f.vx) * 60 * dt / 1.25 * (back ? -1 : 1);
          v.walkUntil = this.t + 0.1;
          clip = 'walk'; t = ((v.walkPh % 1) + 1) % 1; break;
        }
        case 'run': v.walkPh += dt * 1.5; clip = 'run'; t = (v.walkPh % 0.66 + 0.66) % 0.66; break;
        case 'backdash': clip = 'dash'; t = 0.5 - 0.4 * clamp((f.sf + al) / 20, 0, 1); break;
        case 'jumpsquat': clip = 'jump'; t = 0.1; blendS = 0.03; break;
        case 'jump': clip = 'jump'; t = clamp(0.25 + (0.15 - f.vy) * 2.2, 0.2, 0.7); break;
        case 'land': clip = 'jump'; t = 0.75; blendS = 0.03; break;
        case 'roll': clip = 'dash'; t = 0.2 + 0.3 * clamp((f.sf + al) / 26, 0, 1); opts = LOW_POSE; break;
        case 'guard': clip = 'block'; t = 0.3; blendS = 0.03; if (f.guardLow) opts = LOW_POSE; break;
        case 'hit': {
          // 0.06 秒内甩到受击的顶点，定格期间停在那里（硬直不走），随后随硬直慢慢回正——每一击都看得出打在哪儿、多重
          const R = v.react || {};
          clip = f.hitLow ? 'hitLow' : R.clip || 'hitMid'; blendS = 0.015;
          const u = clamp(1 - f.stun / Math.max(1, R.stun0 || f.stun || 1), 0, 1);
          t = v.hitAge < 0.06 ? 0.065 * (v.hitAge / 0.06) : 0.065 + u * u * 0.355;
          if (f.hitLow) opts = LOW_POSE; break;
        }
        case 'launch': clip = 'knockdown'; blendS = 0.03; t = clamp(0.15 + (0.12 - f.vy) * 2.4, 0.1, 0.55); break;
        case 'down': clip = f.sf < 14 ? 'knockdown' : 'getup'; t = f.sf < 14 ? 0.6 + (f.sf + al) * 0.02 : clamp((f.sf + al - 14) / 12, 0, 1) * 0.8; if (f.ko) { clip = 'die'; t = 1.35; } break;
        case 'thrown': clip = 'hitHeavy'; t = 0.2; break;
        case 'stand': if (this.t < (v.walkUntil || 0) && v.clip === 'walk') { clip = 'walk'; t = v.t; } break;
        default: break;
      }
      if (sim.roundOver && f.hp > 0 && sim.roundOver.winner === f.idx && sim.endF > 60) { clip = 'victory'; t = clamp((sim.endF - 60) / 60, 0, 1) * 1.6; opts = null; }
      if (f.ko && f.y <= 0 && st !== 'launch') { clip = 'die'; t = 1.35; opts = null; }
      // 黄忠的箭：换弓
      if (bow !== v.bow && f.ch.bow) { v.bow = bow; try { fig.setWeapon(bow ? 'huangbow' : v.weapon); } catch (e) { /* 原样 */ } }
      // 换动作时短暂交叉淡入（攻击 / 受击很快，走停稍慢）：不会一下跳到另一个姿势
      if (clip !== v.clip) { v.prev = { clip: v.clip, t: v.t }; v.blendT = 0; v.clip = clip; v.blendS = blendS; }
      v.t = t;
      v.blendT = Math.min(1, v.blendT + dt / (v.blendS || 0.06));
      const o = Object.assign({}, opts || {});
      if (v.prev && v.blendT < 1) { const w = v.blendT * v.blendT * (3 - 2 * v.blendT); o.blend = { clip: v.prev.clip, t: v.prev.t, w }; }
      try { fig.setPose(clip, t, o); } catch (e) { fig.setPose('idle', 0); }
      if (opts === LOW_POSE && CROUCH_Q && fig.bones && fig.bones.spine) fig.bones.spine.quaternion.multiply(CROUCH_Q);
      v.holder.position.set(f.rx, f.ry, 0);
      // 定格时挨打的一方轻轻颤动
      // 定格中挨打（挡住）的一方左右急颤（约 30 赫兹），出手的一方纹丝不动；命中的一刻整个人被打得往后一错，定格结束后滑回
      if (sim.hitstop > 0 && (st === 'hit' || st === 'guard' || st === 'launch')) v.holder.position.x += (Math.sin(this.t * 190) >= 0 ? 1 : -1) * (st === 'guard' ? 0.014 : v.shakeA || 0.03);
      if (v.recoil > 0) { v.holder.position.x -= f.face * v.recoil; if (sim.hitstop <= 0) v.recoil = Math.max(0, v.recoil - dt * (0.5 + v.recoil * 8)); }
      v.holder.scale.x = f.face;
      this.slashes(v, f);
      if (fig.update) fig.update(dt);
    }
    drawProjs(dt) {
      const live = new Set(), FX = SG.FightFx;
      for (const p of this.sim.projs) {
        live.add(p.id);
        let pv = this.projViews.get(p.id);
        if (!pv) { pv = FX.make(this, p); this.projViews.set(p.id, pv); }
        const q = Object.create(p); q.x = p.rx != null ? p.rx : p.x; q.y = p.ry != null ? p.ry : p.y;
        pv.update(q, this.t, dt);
        if (p.kind === 'pillar' && p.t >= p.delay && !p.roared) { p.roared = true; fsx('fm-fire', 1, p.x); this.shake = Math.max(this.shake, 0.05); }
      }
      for (const [id, pv] of this.projViews) if (!live.has(id)) { FX.dispose(this, pv); this.projViews.delete(id); }
      FX.tick(this, dt);
    }
    // ---------------------------------------------------------- 暂停 / 结束 --
    pause() {
      if (this.paused) return;
      this.paused = true;
      const pz = el('div', 'fm-pause', null, this.hud);
      const box = el('div', 'box', '<h2>暂停</h2>', pz);
      const b1 = el('button', 'fm-btn is-main', '继续', box);
      const b2 = el('button', 'fm-btn', '出招表', box);
      const b3 = el('button', 'fm-btn', '退出单挑', box);
      const close = () => { window.removeEventListener('keydown', onKey, true); pz.remove(); this.paused = false; this.keys.edge.clear(); };
      const onKey = e => { if (e.key === 'Escape' && !this.root.querySelector('.fm-ml')) { e.preventDefault(); e.stopPropagation(); close(); } };
      window.addEventListener('keydown', onKey, true);
      b1.onclick = close;
      b2.onclick = () => moveList(this.sim.f[0].ch.id, this.root);
      b3.onclick = () => { close(); this.finish(true); };
      b1.focus();
    }
    finish(quit) {
      if (this.over) return;
      this.over = true;
      const r = this.sim.result;
      this.dispose();
      this.done({ quit: !!quit, winner: r ? r.winner : -1, wins: this.sim.wins.slice(), stats: this.sim.f.map(f => f.stats) });
    }
    dispose() {
      try { SG.Gfx.popScreen(this.screen); } catch (e) { /* 忽略 */ }
      this.keys.dispose();
      for (const v of this.views) { try { v.fig.dispose(); } catch (e) { /* 忽略 */ } }
      for (const pv of this.projViews.values()) SG.FightFx.dispose(this, pv);
      this.projViews.clear(); SG.FightFx.clear(this);
      try { if (this.stage && this.stage.dispose) this.stage.dispose(); } catch (e) { /* 忽略 */ }
      for (const L of [this.sparks, this.inks]) for (const p of L) p.s.material.dispose();
      if (this.texSoft) this.texSoft.dispose();
      this.hud.remove();
      if (FightMode.active === this) FightMode.active = null;
    }
  }

  // ================================================================ 结果 --
  function resultScreen(root, cfg, res) {
    return new Promise(resolve => {
      const pg = el('div', 'fm-page', null, root);
      const win = res.winner === 0;
      el('h1', 'fm-h1', win ? '胜' : res.winner === 1 ? '败' : '平', pg).style.color = win ? '#B8392A' : '#1E1A19';
      const s = res.stats[0];
      el('div', 'fm-sub', esc(cfg.p1.name) + ' 对 ' + esc(cfg.p2.name) + '（' + res.wins[0] + ' : ' + res.wins[1] + '）<br>'
        + '命中 ' + s.hits + ' · 最多 ' + s.maxCombo + ' 连击 · 必杀 ' + s.specials + ' · 超必杀 ' + s.supers + ' · 投 ' + s.throws + ' · 浮空追击 ' + s.juggles, pg);
      const row = el('div', 'fm-row', null, pg);
      const a = el('button', 'fm-btn is-main', '再战', row);
      const b = el('button', 'fm-btn', '换将', row);
      const c = el('button', 'fm-btn', '退出单挑', row);
      const go = v => { window.removeEventListener('keydown', onKey, true); pg.remove(); resolve(v); };
      a.onclick = () => go('again'); b.onclick = () => go('select'); c.onclick = () => go('quit');
      const onKey = e => { if (e.key === 'Enter') { e.preventDefault(); go('again'); } else if (e.key === 'Escape') { e.preventDefault(); go('quit'); } };
      window.addEventListener('keydown', onKey, true);
      a.focus();
    });
  }

  // ================================================================ 入口 --
  async function open(opts) {
    opts = opts || {};
    if (FightMode.busy) return;
    if (!SG.Fight || !SG.FightChars || !SG.Gfx || !SG.Gfx.renderer || !SG.Figure) { if (SG.UI && SG.UI.toast) SG.UI.toast('单挑模式需要三维画面', { seconds: 2.4 }); return; }
    FightMode.busy = true;
    injectCss();
    const root = el('div', 'fm-root', null, document.body);
    document.documentElement.classList.add('sg-fm-on');      // 单挑模式开着时，游戏本身的界面（标题 / 地图上的面板）藏起来
    try {
      let cfg = null, last = null;
      const FC = SG.FightChars;
      if (opts.p1 && opts.p2) cfg = { p1: FC.byId[opts.p1], p2: FC.byId[opts.p2], level: opts.level || 0.6 };
      for (;;) {
        if (!cfg) { cfg = await selectScreen(root, last); if (!cfg) break; }
        last = cfg;
        try { if (SG.InkPost && SG.InkPost.wipe) SG.InkPost.wipe(0.8); } catch (e) { /* 忽略 */ }
        const res = await new Promise(r => new Fight(root, cfg, r));
        if (res.quit) break;
        const next = await resultScreen(root, cfg, res);
        if (next === 'quit') break;
        if (next === 'select') cfg = null;
      }
    } catch (e) { console.error(e); }
    finally { root.remove(); document.documentElement.classList.remove('sg-fm-on'); FightMode.busy = false; FightMode.active = null; }
  }
  const FightMode = { open, moveList, active: null, busy: false, manualClock: false, auto: false, LEVELS, KEYS };
  SG.FightMode = FightMode;
})();
