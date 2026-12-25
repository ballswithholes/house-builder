'use strict';
/* ==========================================================================
   三国志-霸王的世界 · 第四版界面 · 图标登记表（UI-V4 §3.6；DOMESTIC-FX §6；INTEGRATION §10.4）
   图标是「数据」：每个图标是一串图元（Unity 的 Raster.cs 按同一份数据栅格化），浏览器把它拼成 SVG 字符串并缓存。
   画法（DOMESTIC-FX §6.1）：64 × 64 视窗、墨线 #241a21 2.5、平涂分面、一主色 + 至多一辅色、独立剪影（24 px 可辨，
   与其他图标至少相差 18 % —— tests/ui-v4.html 检查）。包括 DOMESTIC-FX 的 37 个指令 / 时刻图标（SG.CmdIcons 从这里读），
   以及顶梁、资源、属性、装备槽、菜单、设置、列表、武林大会、四季的图标。

   图元：['path', d, fill, stroke?, width?, opt?] · ['circle', cx, cy, r, fill, stroke?, width?, opt?]
         ['ellipse', cx, cy, rx, ry, fill, stroke?, width?, opt?] · ['rect', x, y, w, h, rx, fill, stroke?, width?, opt?]
         ['text', x, y, size, 文字, fill] · ['g', 'ci-a' | 'ci-b' | null, [子图元], { t: transform, op }?]
         颜色：调色板名（PAL）、'#hex'、'fc'（势力色 var(--fc)）或 null；opt：{ op: 不透明度, dash: 虚线 }；线一律圆头圆角。
   每个定义：{ n: 中文名, g: 组（cmd shell res stat slot menu set list tour season）, a: 主色, h: 悬停微动画, p: 图元 }

   SG.UIIcons.def(id, def) · has(id) · get(id) · list(group?) → ids（不含别名）· alias(id) → 真实 id
   SG.UIIcons.svg(id, size?, opts?) → SVG 字符串（按 id + 尺寸 + 类名缓存；opts：{ cls, title, fc }）
   SG.UIIcons.el(id, size?, opts?) → <svg> 元素（DOM 可用时）
   SG.UIIcons.PAL / names / anims       数据（导出 Unity 用）
   未知 id 返回「帮助」图标（不抛错）。纯数据 + 字符串，Node 可载入。悬停微动画（<g class="ci-a">）的关键帧在 css/style.css（.ico-h-<名>）。
   ========================================================================== */
(function () {
  const W = typeof window !== 'undefined' ? window : globalThis;
  const SG = (W.SG = W.SG || {});

  // <ICON-DATA>
  const PAL = {"ink":"#241a21","paper":"#f3e7cc","paper2":"#e3d0a8","zhu":"#c8382c","zhuHi":"#e0604a","zhuLo":"#8a2418","zhuInk":"#5a1a12","gold":"#e8b54a","goldHi":"#f8dc8e","goldLo":"#a8742e","bronze":"#a0703f","bronzeHi":"#d2a06a","bronzeLo":"#5e3f22","jade":"#4f9a76","jadeHi":"#8fd4a8","ochre":"#c99a2e","ochreHi":"#e2bd5c","indigo":"#3b4f7a","indigoHi":"#5f78a8","teal":"#3aa5a0","plum":"#8a5fc0","plumHi":"#b48ae0","ember":"#e07a3a","amber":"#d9933a","tile":"#808da6","tileHi":"#a6b2c8","wood":"#8c6a48","woodHi":"#b08860","woodLo":"#5a3e2c","steel":"#c9d2da","steelHi":"#eef2f5","steelLo":"#8b98a6","lq":"#2a2430","lqHi":"#4a3a44","cream":"#eadfc4","green":"#3f7f4a","greenHi":"#6aa65e","sky":"#8fb6d0","patina":"#4e8c86","dai":"#2e4466"};
  const ALIAS = {"titles":"title","mount":"horse","defense":"shield","offhand":"shield","weapon":"guandao","treasure":"book","helm":"helmet","enter":"gate","calendarMonth":"month","policy":"mission","audio":"music","video":"eye","game":"play","controls":"hand","seal":"appoint","develop.landKind":"develop.land","close":"x","search2":"mirror","armor":"armour"};
  const DEFS = {
    "develop": {"n":"开发","g":"cmd","a":"jade","h":"sway","p":[["path","M6 52 Q32 42 58 52 L58 58 Q32 48 6 58Z","ochre","ink",2.5],["path","M12 44 Q34 36 56 44 L56 49 Q34 41 12 49Z","ochreHi","ink",2.5],["path","M8 6 L20 42",null,"ink",5.4],["path","M8 6 L20 42",null,"wood",3],["path","M5 10 L14 6",null,"ink",3.5],["path","M18 40 L15 50 M22 39 L24 48",null,"ink",3],["g","ci-a",[["path","M40 42 V22",null,"#2f6b45",2.5],["path","M40 31 Q28 29 25 18 Q38 17 40 29Z","jade","ink",2.5],["path","M40 26 Q50 21 54 10 Q42 11 40 24Z","jadeHi","ink",2.5]]]]},
    "develop.land": {"n":"开发·土地","g":"cmd","a":"jade","h":"sway","p":[["path","M10 34 A22 22 0 0 1 54 34Z","amber","ink",2.5],["path","M18 30 A14 14 0 0 1 32 16",null,"goldHi",2.5],["path","M2 36 Q32 30 62 36 L62 42 Q32 36 2 42Z","ochreHi","ink",2.5],["path","M2 45 Q32 39 62 45 L62 51 Q32 45 2 51Z","ochre","ink",2.5],["path","M2 54 Q32 48 62 54 L62 60 Q32 54 2 60Z","ochreHi","ink",2.5],["g","ci-a",[["path","M32 36 V16",null,"#2f6b45",2.5],["path","M32 25 Q20 23 17 12 Q30 11 32 23Z","jade","ink",2.5],["path","M32 21 Q42 16 46 6 Q35 7 32 19Z","jadeHi","ink",2.5]]]]},
    "develop.industry": {"n":"开发·产业","g":"cmd","a":"ember","h":"tap","p":[["path","M3 28 Q9 26 13 28 H52 V35 H44 Q39 37 37 42 V50 H46 V57 H14 V50 H23 V42 Q21 37 16 35 H11 Q5 35 3 28Z","steel","ink",2.5],["path","M14 31 H49",null,"steelHi",2],["path","M23 50 H37",null,"steelLo",2],["g","ci-a",[["path","M46 22 L58 6",null,"ink",5.4],["path","M46 22 L58 6",null,"woodHi",3],["path","M33 9 L43 1 L52 12 L42 20Z","bronze","ink",2.5]]],["path","M20 22 l2 -6 l2 6 l6 2 l-6 2 l-2 6 l-2 -6 l-6 -2z","goldHi","ink",1.5],["path","M28 12 L31 16 M12 14 L15 18",null,"ember",3]]},
    "develop.town": {"n":"开发·町","g":"cmd","a":"amber","h":"swing","p":[["rect",10,38,34,20,0,"cream","ink",2.5],["path","M3 41 L14 30 H40 L51 41Z","tile","ink",2.5],["rect",17,22,20,9,0,"cream","ink",2.5],["path","M10 24 L27 11 L44 24Z","tile","ink",2.5],["path","M22 58 V47 H31 V58","zhu","ink",2],["rect",35,45,6,6,0,"amber","ink",1.5],["path","M38 10 Q34 6 38 3",null,"ink",4],["path","M38 10 Q34 6 38 3",null,"paper",2],["g","ci-a",[["path","M55 32 V40",null,"ink",1.5],["ellipse",55,46,6,7,"zhu","ink",2],["path","M55 39 V53",null,"zhuLo",1.2],["path","M52 53 H58",null,"gold",2]]]]},
    "recruit": {"n":"征兵","g":"cmd","a":"cinnabar","h":"tap","p":[["ellipse",30,22,18,7,"paper","ink",2.5],["path","M12 22 V44 Q30 54 48 44 V22 Q30 30 12 22Z","zhu","ink",2.5],["path","M12 30 Q30 38 48 30",null,"gold",2],["path","M14 46 L10 58 M46 46 L50 58",null,"ink",2.5],["g","ci-a",[["path","M40 6 L58 26 M56 8 L38 26",null,"ink",3.5],["circle",58,26,3,"wood","ink",1.5],["circle",38,26,3,"wood","ink",1.5]]]]},
    "train": {"n":"训练","g":"cmd","a":"bronze","h":"wobble","p":[["path","M6 60 L30 6",null,"ink",5],["path","M6 60 L30 6",null,"wood",2.6],["path","M26 2 L36 4 L30 14Z","steelHi","ink",1.5],["path","M24 12 L18 10 L20 20Z","steelHi","ink",1.5],["g","ci-a",[["circle",40,36,18,"paper","ink",2.5],["circle",40,36,11,"bronze","ink",2.5],["circle",40,36,5,"zhu","ink",2]]],["path","M40 36 L60 14",null,"ink",3],["path","M54 12 L62 10 L60 18","paper","ink",2]]},
    "search": {"n":"搜索","g":"cmd","a":"indigo","h":"step","p":[["path","M4 32 Q32 4 60 32 Z","indigoHi","ink",2.5],["path","M14 32 Q32 16 50 32",null,"indigo",2],["path","M2 32 H62",null,"ink",2.5],["g","ci-a",[["ellipse",20,44,3.5,5,"ink"],["ellipse",32,51,3.5,5,"ink"],["ellipse",45,46,3,4.5,"ink",null,0,{"op":0.7}]]],["path","M52 12 l2 -5 l2 5 l5 2 l-5 2 l-2 5 l-2 -5 l-5 -2z","goldHi","ink",1.5]]},
    "hire": {"n":"登用","g":"cmd","a":"ochre","h":"bow","p":[["rect",10,12,40,22,4,"paper","ink",2.5],["ellipse",10,23,5,11,"woodHi","ink",2.5],["ellipse",50,23,5,11,"wood","ink",2.5],["path","M16 20 H24 M16 26 H22 M36 20 H44 M36 26 H42",null,"ink",1.6],["g","ci-a",[["path","M30 12 V34",null,"zhu",5],["path","M30 34 L24 46 M30 34 L36 46",null,"zhu",3.5]]],["path","M16 62 Q16 48 26 46 L38 46 Q48 48 48 62Z","ochre","ink",2.5],["path","M24 52 Q32 46 40 52",null,"ink",2]]},
    "move": {"n":"移动","g":"cmd","a":"faction","h":"flutter","p":[["path","M14 58 L20 6",null,"ink",3.5],["g","ci-a",[["path","M19 8 Q36 4 50 12 Q42 18 48 26 Q34 22 17 26Z","fc","ink",2.5],["path","M28 14 Q36 13 42 16",null,"paper",2,{"op":0.7}]]],["path","M26 58 Q38 44 60 44",null,"ochre",6],["path","M26 58 Q38 44 60 44",null,"ink",1.2,{"dash":"3 4"}],["path","M52 36 V50 M60 34 V50 M50 36 L56 31 L62 36",null,"ink",2]]},
    "transport": {"n":"输送","g":"cmd","a":"ochre","h":"roll","p":[["rect",10,22,40,18,3,"wood","ink",2.5],["path","M14 22 Q20 10 28 22 M28 22 Q36 8 44 22","ochreHi","ink",2.5],["path","M50 32 H62",null,"ink",3],["g","ci-a",[["circle",22,46,10,"woodHi","ink",2.5],["circle",22,46,3,"ink"],["path","M22 36 V56 M12 46 H32",null,"ink",1.8]]],["circle",44,50,5,"gold","ink",2],["rect",42.6,48.6,2.8,2.8,0,"ink"]]},
    "diplomacy": {"n":"外交","g":"cmd","a":"plum","h":"sway","p":[["path","M32 4 V60",null,"ink",4.4],["path","M32 4 V60",null,"woodHi",2],["g","ci-a",[["path","M24 14 Q32 22 40 14 M22 24 Q32 34 42 24 M20 34 Q32 46 44 34",null,"plum",5]]],["circle",32,52,8,"jade","ink",2.5],["circle",32,52,2.5,"paper","ink",1.5]]},
    "ally": {"n":"同盟","g":"cmd","a":"plum","h":"pulse","p":[["path","M12 62 L38 4",null,"ink",3.5],["path","M52 62 L26 4",null,"ink",3.5],["path","M36 8 L58 10 L51 17 L58 24 L33 20Z","plum","ink",2.5],["path","M28 8 L6 10 L13 17 L6 24 L31 20Z","gold","ink",2.5],["g","ci-a",[["circle",32,36,5.5,"zhu","ink",2],["path","M29 40 Q24 48 27 56 M35 40 Q40 48 37 56",null,"zhu",3]]]]},
    "discord": {"n":"离间","g":"cmd","a":"plum","h":"crack","p":[["circle",28,38,22,"plum","ink",2.5],["circle",28,38,7,"paper","ink",2.5],["path","M22 20 Q28 24 30 28",null,"plumHi",2.5],["g","ci-a",[["path","M28 15 L24 25 L31 30 L24 39 L32 47 L27 61",null,"paper",4.5],["path","M28 15 L24 25 L31 30 L24 39 L32 47 L27 61",null,"ink",1.6]]],["path","M42 12 Q54 4 59 12 Q62 22 52 21 Q46 20 49 15",null,"ink",5],["path","M42 12 Q54 4 59 12 Q62 22 52 21 Q46 20 49 15",null,"plumHi",2.4]]},
    "persuade": {"n":"拉拢","g":"cmd","a":"plum","h":"gleam","p":[["path","M2 48 Q12 42 22 44 L38 42 Q43 42 43 46 Q43 50 38 50 L30 51 Q38 53 46 49 Q51 48 52 51 Q52 55 47 57 Q36 62 22 61 L2 61Z","cream","ink",2.5],["g","ci-a",[["path","M14 42 Q14 34 20 35 Q22 30 27 30 Q32 30 34 35 Q40 34 40 42Z","gold","ink",2],["path","M18 38 Q19 35 22 35",null,"goldHi",2]]],["path","M38 24 Q38 9 50 8 Q62 9 62 24Z","steel","ink",2.5],["path","M35 24 H62 L60 29 H37Z","plum","ink",2],["path","M50 8 Q49 2 55 1",null,"zhu",3]]},
    "attack": {"n":"出征","g":"cmd","a":"gold","h":"snap","p":[["path","M10 58 L50 10 M54 58 L14 10",null,"ink",3.5],["path","M44 8 L56 4 L52 16 Z M20 8 L8 4 L12 16Z","steelHi","ink",1.5],["g","ci-a",[["path","M18 28 Q32 16 46 28 Q50 42 32 46 Q14 42 18 28Z","gold","ink",2.5],["path","M24 30 L28 36 M32 27 L32 37 M40 30 L36 36",null,"ink",2],["path","M32 24 V48",null,"goldLo",1.5,{"dash":"2 2"}]]]]},
    "reward": {"n":"赏赐","g":"cmd","a":"gold","h":"hop","p":[["ellipse",32,46,26,9,"zhu","ink",2.5],["ellipse",32,43,22,6,"zhuLo"],["rect",12,24,22,16,3,"plumHi","ink",2.5],["path","M12 30 H34",null,"gold",2],["circle",44,36,7,"goldHi","ink",2],["rect",42.04,34.04,3.92,3.92,0,"ink"],["g","ci-a",[["circle",47,21,6,"gold","ink",2],["rect",45.32,19.32,3.36,3.36,0,"ink"]]]]},
    "trade": {"n":"交易","g":"cmd","a":"bronze","h":"tip","p":[["path","M32 6 V16",null,"ink",2.5],["circle",32,6,3.5,"gold","ink",1.5],["g","ci-a",[["path","M6 18 H58",null,"ink",3.5],["path","M14 18 V30",null,"ink",1.6],["path","M5 30 H23 L19 45 H9Z","ochreHi","ink",2.5],["path","M50 18 V34",null,"ink",1.6],["path","M44 34 H56 L54 47 H46Z","bronze","ink",2.5]]],["path","M26 58 H38 L36 52 H28Z","woodLo","ink",2]]},
    "trade.buy": {"n":"买粮","g":"cmd","a":"bronze","h":"nudge","p":[["path","M30 24 Q22 40 26 58 H58 Q62 40 54 24Z","ochreHi","ink",2.5],["path","M30 24 Q42 28 54 24 L50 17 Q42 20 34 17Z","ochre","ink",2.5],["path","M34 22 H50",null,"zhu",2.5],["path","M36 42 H48",null,"ochre",3],["g","ci-a",[["path","M2 40 H18",null,"ink",8],["path","M2 40 H18",null,"jade",4],["path","M15 30 L27 40 L15 50Z","jade","ink",2]]]]},
    "trade.sell": {"n":"卖粮","g":"cmd","a":"bronze","h":"nudge","p":[["path","M44 4 V60",null,"ink",2],["circle",44,12,7,"gold","ink",2],["rect",42.04,10.04,3.92,3.92,0,"ink"],["circle",44,25,7,"goldHi","ink",2],["rect",42.04,23.04,3.92,3.92,0,"ink"],["circle",44,38,7,"gold","ink",2],["rect",42.04,36.04,3.92,3.92,0,"ink"],["circle",44,51,7,"goldHi","ink",2],["rect",42.04,49.04,3.92,3.92,0,"ink"],["g","ci-a",[["path","M2 32 H20",null,"ink",8],["path","M2 32 H20",null,"gold",4],["path","M17 22 L29 32 L17 42Z","gold","ink",2]]],["path","M38 60 H50",null,"zhu",3]]},
    "appoint": {"n":"任命","g":"cmd","a":"teal","h":"stamp","p":[["g","ci-a",[["rect",14,30,36,14,3,"teal","ink",2.5],["path","M20 30 Q20 14 32 12 Q44 14 44 30Z","#2f7f7a","ink",2.5],["circle",32,10,5,"teal","ink",2.5]]],["path","M40 44 Q48 52 58 48",null,"zhu",3.5],["rect",6,50,16,11,0,"zhu","ink",2],["path","M10 55 H18",null,"paper",1.6]]},
    "market": {"n":"市场","g":"cmd","a":"teal","h":"flap","p":[["g","ci-a",[["path","M6 20 L32 8 L58 20 Z","teal","ink",2.5],["path","M6 20 H58 V26 Q52 30 45.6 26 Q39 30 32 26 Q25 30 18.4 26 Q12 30 6 26Z","paper","ink",2.5],["path","M18.4 20 V26 M32 20 V26 M45.6 20 V26",null,"zhu",4]]],["path","M10 26 V58 M54 26 V58",null,"ink",3],["path","M26 30 V52",null,"ink",6],["path","M26 30 V52",null,"steelHi",3],["path","M21 34 H31",null,"ink",2.5],["circle",42,42,8,"bronze","ink",2.5],["circle",42,42,3,"goldHi","ink",1.5]]},
    "title": {"n":"授官","g":"cmd","a":"plum","h":"twinkle","p":[["rect",8,42,44,12,5,"plum","ink",2.5],["path","M16 42 L14 24 Q30 14 46 20 L44 42Z","lq","ink",2.5],["path","M18 28 Q30 22 42 25",null,"gold",2],["path","M46 20 L54 12",null,"ink",2.5],["path","M44 50 Q50 60 60 58",null,"ink",5],["path","M44 50 Q50 60 60 58",null,"gold",2.5],["g","ci-a",[["path","M10.0 4.5 L11.5 8.0 L15.2 8.3 L12.4 10.8 L13.2 14.4 L10.0 12.5 L6.8 14.4 L7.6 10.8 L4.8 8.3 L8.5 8.0 Z","goldHi","ink",1.5],["path","M24.0 0.5 L25.5 4.0 L29.2 4.3 L26.4 6.8 L27.2 10.4 L24.0 8.5 L20.8 10.4 L21.6 6.8 L18.8 4.3 L22.5 4.0 Z","goldHi","ink",1.5],["path","M38.0 2.5 L39.5 6.0 L43.2 6.3 L40.4 8.8 L41.2 12.4 L38.0 10.5 L34.8 12.4 L35.6 8.8 L32.8 6.3 L36.5 6.0 Z","goldHi","ink",1.5]]]]},
    "harvest": {"n":"秋收","g":"cmd","a":"ochre","h":"nod","p":[["path","M20 60 L28 32 Q32 28 36 32 L44 60Z","ochre","ink",2.5],["path","M28 60 L31 34 M36 60 L33 34",null,"ochreHi",2],["g","ci-a",[["path","M30 32 Q20 20 12 24 Q16 12 30 28Z","goldHi","ink",2],["path","M34 32 Q44 18 52 22 Q48 10 34 28Z","goldHi","ink",2],["path","M32 30 Q29 14 33 4 Q38 16 33 30Z","gold","ink",2]]],["path","M25 46 H39",null,"ink",6],["path","M25 46 H39",null,"zhu",3],["path","M50 60 L55 46",null,"ink",5],["path","M50 60 L55 46",null,"wood",2.5],["path","M55 46 Q64 36 56 27 Q59 38 51 43Z","steelHi","ink",2]]},
    "stageUp": {"n":"城池升阶","g":"cmd","a":"gold","h":"rise","p":[["path","M4 52 Q4 44 12 44 Q14 36 22 38 Q26 31 35 35 Q43 30 48 39 Q60 37 60 48 Q60 57 50 57 H12 Q4 57 4 52Z","paper","ink",2.5],["path","M14 50 Q20 46 26 50 M36 48 Q42 44 48 48",null,"tile",2],["g","ci-a",[["path","M6 36 Q32 27 58 36 L51 42 H13Z","tile","ink",2.5],["path","M10 29 H54",null,"ink",6],["path","M10 29 H54",null,"gold",3],["path","M8 31 Q2 20 9 14 Q11 21 16 24 L14 31Z","gold","ink",2],["path","M56 31 Q62 20 55 14 Q53 21 48 24 L50 31Z","gold","ink",2]]]]},
    "month": {"n":"月初","g":"cmd","a":"paper","h":"swing","p":[["path","M44 6 A16 16 0 1 0 58 32 A13 13 0 1 1 44 6Z","goldHi","ink",2.5],["path","M26 22 V28",null,"ink",2],["g","ci-a",[["path","M14 40 Q14 28 26 28 Q38 28 38 40 V52 H14Z","bronze","ink",2.5],["path","M18 36 Q20 32 24 31",null,"bronzeHi",2],["path","M10 52 H42",null,"ink",3],["circle",26,57,3.5,"bronze","ink",1.5]]]]},
    "endMonth": {"n":"结束本月","g":"cmd","a":"amber","h":"sink","p":[["g","ci-a",[["circle",32,34,16,"amber","ink",2.5]]],["path","M4 40 H60 V58 H4Z","indigo","ink",2.5],["path","M18 40 V30 H46 V40","zhu","ink",2.5],["path","M14 30 L32 20 L50 30Z","tile","ink",2.5],["path","M28 58 V48 Q32 44 36 48 V58","ink"],["path","M4 18 Q10 16 14 18 M52 12 Q56 10 60 12",null,"paper",2,{"op":0.8}]]},
    "build": {"n":"营建","g":"cmd","a":"ochre","h":"tap","p":[["path","M8 56 V26 M56 56 V26 M8 30 H56 M8 44 H56 M8 30 L22 44 M56 30 L42 44",null,"ink",5],["path","M8 56 V26 M56 56 V26 M8 30 H56 M8 44 H56 M8 30 L22 44 M56 30 L42 44",null,"ochreHi",2.4],["path","M14 26 L32 12 L50 26Z","tile","ink",2.5],["path","M20 26 L32 17 L38 21",null,"tileHi",2],["g","ci-a",[["path","M40 6 L52 2 L54 8 L42 12Z","bronze","ink",2],["path","M47 7 L58 18",null,"ink",4.4],["path","M47 7 L58 18",null,"wood",2]]],["path","M4 58 H60",null,"ink",3]]},
    "caravan": {"n":"通商","g":"cmd","a":"amber","h":"step","p":[["path","M8 50 L12 36 Q12 26 20 26 Q24 14 30 26 Q34 16 40 26 L48 26 Q50 16 56 16 Q60 18 58 22 L54 24 L52 36 L54 50","ochreHi","ink",2.5],["g","ci-a",[["path","M14 50 V58 M24 40 V58 M42 40 V58 M52 50 V58",null,"ink",3]]],["rect",20,22,16,11,2,"indigo","ink",2],["path","M28 33 V40",null,"ink",1.5],["circle",28,42,2.5,"gold","ink",1.5]]},
    "explore": {"n":"探索","g":"cmd","a":"indigo","h":"drift","p":[["path","M2 58 L22 22 L32 36 L42 14 L62 58Z","indigoHi","ink",2.5],["path","M22 22 L27 30 L19 28Z M42 14 L48 26 L38 23Z","paper"],["path","M42 14 L42 4",null,"ink",2],["path","M42 4 L54 8 L42 12","zhu","ink",1.5],["path","M8 60 L18 34",null,"ink",4.4],["path","M8 60 L18 34",null,"woodHi",2],["g","ci-a",[["path","M24 12 Q28 6 34 10 Q38 6 42 10",null,"ink",4.5],["path","M24 12 Q28 6 34 10 Q38 6 42 10",null,"paper",2]]],["ellipse",22,56,6,3,"jade","ink",1.5]]},
    "gift": {"n":"赠礼","g":"cmd","a":"cinnabar","h":"lift","p":[["rect",10,30,44,28,3,"zhu","ink",2.5],["path","M32 30 V58 M10 42 H54",null,"gold",4],["g","ci-a",[["rect",7,22,50,10,2,"zhuHi","ink",2.5],["path","M32 22 Q20 6 16 14 Q14 22 32 22 Q44 6 48 14 Q50 22 32 22Z","goldHi","ink",2]]]]},
    "marriage": {"n":"联姻","g":"cmd","a":"cinnabar","h":"tilt","p":[["path","M17 24 Q32 8 47 24",null,"zhu",3],["circle",32,15,4,"gold","ink",1.5],["g","ci-a",[["path","M4 26 H30 Q30 44 17 44 Q4 44 4 26Z","zhu","ink",2.5],["path","M6 30 H28",null,"gold",2],["path","M17 44 V52",null,"ink",3],["ellipse",17,54,7,3,"gold","ink",1.5]]],["path","M34 26 H60 Q60 44 47 44 Q34 44 34 26Z","zhu","ink",2.5],["path","M36 30 H58",null,"gold",2],["path","M47 44 V52",null,"ink",3],["ellipse",47,54,7,3,"gold","ink",1.5],["path","M22 60 Q32 54 42 60",null,"zhu",2.5]]},
    "tribute": {"n":"贡赋","g":"cmd","a":"bronze","h":"drop","p":[["rect",10,24,44,6,2,"bronzeHi","ink",2],["path","M14 30 H50 Q50 46 32 48 Q14 46 14 30Z","bronze","ink",2.5],["path","M17 24 V15 H24 V24 M40 24 V15 H47 V24",null,"ink",3],["path","M18 36 H46",null,"gold",2],["path","M20 46 L15 60 M44 46 L49 60 M32 48 V60",null,"ink",4],["g","ci-a",[["circle",32,9,6,"gold","ink",2],["rect",30.32,7.32,3.36,3.36,0,"ink"]]]]},
    "hostage": {"n":"质子","g":"cmd","a":"plum","h":"turn","p":[["path","M2 60 V26 H24 V60Z","cream","ink",2.5],["path","M0 27 L13 16 L26 27Z","tile","ink",2.5],["path","M7 60 V46 Q13 39 19 46 V60","ink"],["path","M33 60 L35 31 Q43 25 51 31 L53 60Z","plum","ink",2.5],["g","ci-a",[["circle",43,19,7,"#3a2a24","ink",2],["circle",43,11,3,"ink"]]],["path","M30 26 L58 35",null,"ink",4.4],["path","M30 26 L58 35",null,"wood",2],["circle",57,39,6.5,"paper","ink",2]]},
    "truce": {"n":"停战","g":"cmd","a":"jade","h":"flutter","p":[["path","M4 20 L56 50",null,"ink",4.8],["path","M4 20 L56 50",null,"wood",2.4],["path","M54 46 L64 55 L52 55Z","steelHi","ink",1.5],["g","ci-a",[["path","M6 20 L8 4 L26 10 L10 16Z","paper","ink",2]]],["path","M12 60 Q30 40 50 10",null,"ink",4.5],["path","M12 60 Q30 40 50 10",null,"jade",2],["path","M20 50 Q12 50 14 42 Q20 44 20 50Z M30 38 Q22 36 26 28 Q32 32 30 38Z M40 26 Q34 22 40 16 Q44 22 40 26Z M26 46 Q32 50 36 44 Q30 40 26 46Z M36 34 Q42 36 46 30 Q40 26 36 34Z","jadeHi","ink",1.5]]},
    "tradepact": {"n":"互市","g":"cmd","a":"teal","h":"slide","p":[["path","M4 18 H29 L33 25 L27 32 L33 39 L29 46 H4 Q0 32 4 18Z","teal","ink",2.5],["path","M10 24 V40 M17 24 V40",null,"ink",1.6],["g","ci-a",[["path","M60 18 H35 L39 25 L33 32 L39 39 L35 46 H60 Q64 32 60 18Z","bronze","ink",2.5],["path","M46 24 V40 M53 24 V40",null,"ink",1.6]]],["path","M8 46 Q4 54 10 60 M56 46 Q60 54 54 60",null,"zhu",3]]},
    "submit": {"n":"归附","g":"cmd","a":"gold","h":"rise","p":[["path","M4 60 Q2 46 12 41 L25 40 Q30 40 30 45 V50 H34 V45 Q34 40 39 40 L52 41 Q62 46 60 60Z","cream","ink",2.5],["path","M12 47 H22 M42 47 H52",null,"ink",1.6],["g","ci-a",[["rect",19,27,26,12,2,"gold","ink",2.5],["path","M25 27 Q25 13 32 11 Q39 13 39 27Z","goldHi","ink",2.5],["path","M39 20 Q50 14 56 24",null,"zhu",3]]]]},
    "mission": {"n":"国策","g":"cmd","a":"cinnabar","h":"unroll","p":[["rect",12,10,28,44,0,"paper","ink",2.5],["rect",8,5,36,7,3.5,"wood","ink",2],["g","ci-a",[["rect",8,52,36,7,3.5,"wood","ink",2]]],["path","M18 18 V40 M24 18 V36 M30 18 V42",null,"ink",1.6,{"op":0.7}],["rect",26,40,10,10,0,"zhu","ink",1.5],["path","M42 30 L49 41 L62 16",null,"ink",8],["path","M42 30 L49 41 L62 16",null,"zhu",4.5]]},
    "generals": {"n":"武将","g":"shell","a":"steel","h":"tip","p":[["path","M46 4 L22 54",null,"ink",5.4],["path","M46 4 L22 54",null,"wood",3],["path","M20 52 L17 60 L25 56Z","ink"],["path","M14 40 Q14 18 32 16 Q50 18 50 40Z","steel","ink",2.5],["path","M14 40 Q14 22 28 18 Q22 28 22 40Z","steelHi",null,0,{"op":0.8}],["path","M10 40 H54 L50 46 H14Z","bronze","ink",2.5],["g","ci-a",[["path","M32 16 Q30 6 38 4 Q34 10 40 14Z","zhu","ink",2]]]]},
    "factions": {"n":"势力","g":"shell","a":"ochre","h":"pop","p":[["rect",8,12,48,40,3,"paper","ink",2.5],["path","M8 26 Q20 20 30 30 T56 28 M18 52 Q26 40 40 44",null,"ochre",2],["path","M6 10 V54 M58 10 V54",null,"ink",7],["path","M6 10 V54 M58 10 V54",null,"wood",3.5],["g","ci-a",[["path","M20 30 V18 L28 21 L20 24","zhu","ink",1.5],["path","M38 40 V28 L46 31 L38 34","indigo","ink",1.5],["path","M44 22 V12 L51 15 L44 18","jade","ink",1.5]]]]},
    "chronicle": {"n":"大事","g":"shell","a":"ochre","h":"pop","p":[["path","M10 14 H54 V50 H10Z","ochreHi","ink",2.5],["path","M17 14 V50 M24 14 V50 M31 14 V50 M38 14 V50 M45 14 V50",null,"ink",1.5],["path","M2 22 H62 M2 42 H62",null,"ink",5],["path","M2 22 H62 M2 42 H62",null,"zhu",2.6],["g","ci-a",[["path","M13 26 V34 M20 26 V38 M27 26 V36 M34 26 V39",null,"ink",1.6,{"op":0.7}]]]]},
    "settings": {"n":"设置","g":"shell","a":"bronze","h":"swing","p":[["path","M8 10 H22 V40 H52 V54 H8Z","bronze","ink",2.5],["path","M12 14 H18 V44 H48 V50 H12Z","bronzeHi",null,0,{"op":0.55}],["g","ci-a",[["path","M42 6 L32 30 M42 6 L56 30",null,"ink",3],["circle",42,8,4,"goldHi","ink",2],["path","M34 26 Q44 34 54 26",null,"ink",1.6]]]]},
    "menu": {"n":"菜单","g":"shell","a":"ochre","h":"pop","p":[["rect",8,10,48,11,3,"ochreHi","ink",2.5],["g","ci-a",[["rect",8,27,48,11,3,"ochre","ink",2.5]]],["rect",8,44,48,11,3,"ochreHi","ink",2.5],["path","M20 6 V59 M44 6 V59",null,"ink",5],["path","M20 6 V59 M44 6 V59",null,"zhu",2.4]]},
    "gold": {"n":"金","g":"res","a":"gold","h":"bounce","p":[["path","M8 40 Q8 24 20 26 Q24 18 32 18 Q40 18 44 26 Q56 24 56 40 Q56 50 32 50 Q8 50 8 40Z","gold","ink",2.5],["path","M20 30 Q32 40 44 30 Q42 38 32 38 Q22 38 20 30Z","goldLo"],["path","M14 36 Q16 30 20 30",null,"goldHi",2.4]]},
    "food": {"n":"粮","g":"res","a":"ochre","h":"bounce","p":[["path","M16 24 Q12 40 16 58 H48 Q52 40 48 24Z","ochreHi","ink",2.5],["path","M16 24 Q32 30 48 24 L44 18 Q32 22 20 18Z","ochre","ink",2.5],["path","M32 18 Q28 8 22 6 M32 18 Q36 8 44 6 M32 18 V4",null,"ink",2],["circle",22,6,2.6,"goldHi","ink",1.5],["circle",44,6,2.6,"goldHi","ink",1.5],["circle",32,4,2.6,"goldHi","ink",1.5],["path","M24 38 H40",null,"zhu",3]]},
    "token": {"n":"令","g":"res","a":"cinnabar","h":"tip","p":[["path","M12 58 L48 12",null,"ink",4.4],["path","M12 58 L48 12",null,"woodHi",2],["path","M48 12 L57 5 L53 17Z","steelHi","ink",2],["g","ci-a",[["path","M20 46 L36 46 L29 32 Z","zhu","ink",2]]],["path","M12 58 L7 53 M12 58 L17 62",null,"ink",2]]},
    "city": {"n":"城","g":"res","a":"cream","h":"pop","p":[["path","M6 30 H58 V56 H6Z","cream","ink",2.5],["path","M6 30 V24 H12 V30 M18 30 V24 H24 V30 M40 30 V24 H46 V30 M52 30 V24 H58 V30","cream","ink",2.5],["path","M24 56 V44 Q32 36 40 44 V56","zhu","ink",2.5],["path","M20 24 L32 12 L44 24Z","tile","ink",2.5]]},
    "troops": {"n":"兵","g":"res","a":"cinnabar","h":"bounce","p":[["path","M16 60 V12 M32 60 V6 M48 60 V12",null,"ink",3],["path","M16 4 L20 14 H12Z M32 -2 L36 8 H28Z M48 4 L52 14 H44Z","steelHi","ink",1.5],["path","M12 16 Q16 22 20 16 M28 10 Q32 16 36 10 M44 16 Q48 22 52 16","zhu","ink",1.5],["path","M8 44 H56 V56 H8Z","zhu","ink",2.5]]},
    "prestige": {"n":"声望","g":"res","a":"cinnabar","h":"pulse","p":[["path","M32 44 V56",null,"ink",5],["path","M32 44 V56",null,"gold",2],["path","M26 54 L32 64 L38 54Z","zhu","ink",1.5],["circle",32,24,22,"zhu","ink",2.5],["circle",32,24,17,null,"paper",2],["text",32,33,23,"望","paper"]]},
    "missions": {"n":"国策","g":"res","a":"ochre","h":"pop","p":[["g",null,[["rect",26,8,12,50,3,"ochreHi","ink",2.5],["path","M32 12 V30",null,"ink",1.6,{"op":0.6}]],{"t":"rotate(-36 32 62)"}],["g",null,[["rect",26,8,12,50,3,"paper2","ink",2.5],["path","M32 12 V30",null,"ink",1.6,{"op":0.6}]],{"t":"rotate(36 32 62)"}],["rect",25,4,14,52,3,"ochreHi","ink",2.5],["path","M32 10 V34",null,"ink",1.6,{"op":0.6}],["circle",32,50,5,"zhu","ink",1.5]]},
    "calendar": {"n":"年历","g":"res","a":"cinnabar","h":"swing","p":[["rect",12,10,40,50,3,"paper","ink",2.5],["rect",8,5,48,10,3,"zhu","ink",2.5],["circle",20,10,2,"goldHi"],["circle",44,10,2,"goldHi"],["g","ci-a",[["path","M36 22 A11 11 0 1 0 42 40 A8.5 8.5 0 1 1 36 22Z","gold","ink",2]]],["path","M18 50 H46 M18 55 H40",null,"ink",1.6,{"op":0.6}]]},
    "war": {"n":"武","g":"stat","a":"war","h":"tip","p":[["path","M32 4 L38 12 L36 44 H28 L26 12Z","steel","ink",2.5],["path","M32 6 V42",null,"steelHi",2],["path","M18 44 H46 L44 50 H20Z","gold","ink",2.5],["path","M29 50 H35 V58 H29Z","zhu","ink",2],["circle",32,60,3,"gold","ink",1.5]]},
    "intel": {"n":"智","g":"stat","a":"int","h":"sway","p":[["path","M32 58 V36",null,"ink",4],["path","M32 36 Q8 30 10 10 Q22 4 32 12 Q42 4 54 10 Q56 30 32 36Z","paper","ink",2.5],["path","M32 36 L20 10 M32 36 V8 M32 36 L44 10",null,"indigoHi",1.8]]},
    "pol": {"n":"政","g":"stat","a":"pol","h":"tip","p":[["path","M38 6 L44 10 L22 48 L16 46Z","wood","ink",2.5],["path","M16 46 L22 48 L18 58 Q12 60 12 56Z","ink","ink",1.5],["path","M36 8 L42 12",null,"gold",3],["rect",34,40,22,14,3,"jade","ink",2.5],["path","M38 47 H52",null,"paper",2]]},
    "training": {"n":"训","g":"stat","a":"ochre","h":"wobble","p":[["path","M16 60 L24 44 M48 60 L40 44 M32 60 V48",null,"ink",3.5],["circle",32,28,22,"paper","ink",2.5],["circle",32,28,14,"ochre","ink",2.5],["circle",32,28,6,"zhu","ink",2]]},
    "loyalty": {"n":"忠","g":"stat","a":"cinnabar","h":"pulse","p":[["path","M32 56 Q10 40 10 24 Q10 12 22 12 Q30 12 32 22 Q34 12 42 12 Q54 12 54 24 Q54 40 32 56Z","zhu","ink",2.5],["path","M18 22 Q20 16 26 16",null,"zhuHi",3],["path","M24 30 Q32 38 40 30 Q32 22 24 30Z",null,"gold",2]]},
    "level": {"n":"等级","g":"stat","a":"gold","h":"spin","p":[["path","M32 4 L39 22 L58 24 L44 37 L48 56 L32 46 L16 56 L20 37 L6 24 L25 22Z","goldHi","ink",2.5],["path","M32 12 L36 24 L32 40 L28 24Z","gold"]]},
    "combo": {"n":"连段","g":"stat","a":"gold","h":"pop","p":[["circle",11,32,8,"#5fb3a8","ink",2.5],["path","M32 22 L42 32 L32 42 L22 32Z","#e0a24a","ink",2.5],["path","M53 21 L62 41 H44Z","#d2553a","ink",2.5]]},
    "tactic": {"n":"计策","g":"stat","a":"int","h":"sway","p":[["path","M20 22 Q8 34 10 48 Q12 60 32 60 Q52 60 54 48 Q56 34 44 22Z","indigo","ink",2.5],["path","M18 22 H46 L42 14 Q32 18 22 14Z","indigoHi","ink",2.5],["path","M22 22 Q32 26 42 22",null,"gold",3],["path","M42 20 Q54 10 50 4",null,"gold",2.5],["path","M24 36 L40 52 M40 36 L24 52",null,"goldHi",3],["circle",32,44,4,"zhu","ink",1.5]]},
    "special": {"n":"必杀","g":"stat","a":"war","h":"spin","p":[["path","M32 4 L38 26 L60 32 L38 38 L32 60 L26 38 L4 32 L26 26Z","zhu","ink",2.5],["path","M32 14 L35 29 L50 32 L35 35 L32 50 L29 35 L14 32 L29 29Z","goldHi"]]},
    "formation": {"n":"阵型","g":"stat","a":"int","h":"pop","p":[["rect",6,20,12,12,2,"indigoHi","ink",2],["rect",26,10,12,12,2,"zhu","ink",2],["rect",46,20,12,12,2,"indigoHi","ink",2],["rect",16,40,12,12,2,"indigoHi","ink",2],["rect",36,40,12,12,2,"indigoHi","ink",2]]},
    "bonds": {"n":"羁绊","g":"stat","a":"cinnabar","h":"pulse","p":[["path","M20 20 Q32 8 44 20 Q56 32 44 44 Q32 56 20 44 Q8 32 20 20Z",null,"ink",7.5],["path","M20 20 Q32 8 44 20 Q56 32 44 44 Q32 56 20 44 Q8 32 20 20Z",null,"zhu",4.5],["path","M26 32 L38 32 M32 26 V38",null,"zhu",4],["path","M30 46 L24 60 M34 46 L40 60",null,"zhu",3]]},
    "history": {"n":"履历","g":"stat","a":"ochre","h":"pop","p":[["rect",6,18,12,40,2,"paper","ink",2.5],["rect",22,10,12,48,2,"paper","ink",2.5],["rect",38,4,12,54,2,"paper","ink",2.5],["path","M12 24 V40 M28 16 V36 M44 10 V30",null,"ink",1.8,{"op":0.7}],["rect",48,44,12,12,0,"zhu","ink",1.5]]},
    "guandao": {"n":"兵器","g":"slot","a":"steel","h":"tip","p":[["path","M50 60 L22 22",null,"ink",4.4],["path","M50 60 L22 22",null,"green",2],["path","M22 22 Q8 18 6 4 Q20 2 30 12 L26 20Z","steelHi","ink",2.5],["path","M20 18 Q12 14 10 6",null,"steelLo",1.5],["path","M22 22 L28 18 L30 26Z","jade","ink",1.5],["path","M28 28 Q34 30 30 36",null,"zhu",3]]},
    "shield": {"n":"副手","g":"slot","a":"wood","h":"pop","p":[["path","M32 4 L56 12 Q56 44 32 60 Q8 44 8 12Z","wood","ink",2.5],["path","M32 10 L50 16 Q50 42 32 54Z","woodLo",null,0,{"op":0.45}],["circle",32,28,9,"goldHi","ink",2.5],["path","M26 28 Q32 20 38 28 Q32 36 26 28Z","zhu"]]},
    "armour": {"n":"铠甲","g":"slot","a":"ochre","h":"pop","p":[["path","M18 10 L46 10 L52 20 L50 54 L14 54 L12 20Z","ochre","ink",2.5],["path","M14 22 H50 M14 30 H50 M14 38 H50 M14 46 H50",null,"goldLo",2],["path","M24 10 Q32 18 40 10","green","ink",2],["path","M12 20 L4 28 L8 40 L14 34 M52 20 L60 28 L56 40 L50 34","greenHi","ink",2],["circle",32,30,5,"goldHi","ink",1.5]]},
    "helmet": {"n":"头盔","g":"slot","a":"green","h":"pop","p":[["path","M12 44 Q12 16 32 14 Q52 16 52 44Z","green","ink",2.5],["path","M16 40 Q16 22 28 18",null,"greenHi",3],["path","M6 44 H58 L53 52 H11Z","gold","ink",2.5],["path","M32 14 V6",null,"ink",2.5],["path","M32 6 Q26 2 22 6 Q28 8 32 6Z","zhu","ink",1.5],["path","M28 30 L32 24 L36 30 L32 34Z","goldHi","ink",1.5]]},
    "horse": {"n":"坐骑","g":"slot","a":"cinnabar","h":"nod","p":[["path","M14 58 L18 36 Q10 30 14 20 L22 8 L26 16 Q44 14 52 30 L56 44 Q54 50 48 46 L42 38 L36 42 L38 58Z","zhu","ink",2.5],["path","M22 8 Q32 6 40 16 Q30 18 26 16Z","zhuInk"],["path","M26 16 Q20 26 22 36",null,"zhuInk",5],["circle",34,22,2.2,"ink"]]},
    "book": {"n":"宝物","g":"slot","a":"ochre","h":"tip","p":[["g",null,[["rect",4,22,56,20,10,"ochreHi","ink",2.5],["ellipse",54,32,6,10,"ochre","ink",2.5],["path","M16 22 V42 M26 22 V42 M36 22 V42",null,"ink",1.5],["path","M20 20 V44 M40 20 V44",null,"zhu",3]],{"t":"rotate(-30 32 32)"}]]},
    "bow": {"n":"弓","g":"slot","a":"wood","h":"pop","p":[["path","M18 4 Q50 32 18 60",null,"ink",5],["path","M18 4 Q50 32 18 60",null,"woodHi",2.5],["path","M18 4 V60",null,"ink",1.2],["path","M8 32 H54",null,"ink",2],["path","M54 32 L46 28 L46 36Z","steelHi","ink",1.5]]},
    "play": {"n":"继续","g":"menu","a":"cinnabar","h":"nudge","p":[["path","M18 10 L52 32 L18 54Z","zhu","ink",2.5],["path","M22 18 L22 30",null,"zhuHi",3]]},
    "save": {"n":"记录","g":"menu","a":"lq","h":"tip","p":[["rect",6,42,38,16,4,"lq","ink",2.5],["ellipse",25,48,11,4,"#3b3440"],["g","ci-a",[["path","M48 4 L57 11 L31 44 L24 42Z","wood","ink",2.5],["path","M24 42 L31 44 L22 53Z","ink"]]]]},
    "load": {"n":"读取","g":"menu","a":"paper","h":"unroll","p":[["rect",10,18,44,30,2,"paper","ink",2.5],["path","M10 14 V52",null,"ink",9],["path","M10 14 V52",null,"wood",5],["path","M54 14 V52",null,"ink",9],["path","M54 14 V52",null,"wood",5],["path","M20 26 H44 M20 33 H40 M20 40 H36",null,"ink",2]]},
    "dossier": {"n":"卷宗","g":"menu","a":"indigo","h":"pop","p":[["g",null,[["rect",8,14,40,44,2,"indigoHi","ink",2.5]],{"t":"rotate(-10 32 32)"}],["rect",16,8,40,44,2,"indigo","ink",2.5],["path","M16 18 H56",null,"indigoHi",2.5],["rect",26,24,16,22,0,"paper","ink",2],["rect",30,36,8,8,0,"zhu"],["path","M48 52 L50 62 L54 56 L58 60 L56 50","zhu","ink",1.5]]},
    "help": {"n":"帮助","g":"menu","a":"paper","h":"swing","p":[["path","M32 2 V12",null,"zhu",2.5],["g",null,[["path","M14 12 H50 V58 L32 50 L14 58Z","paper","ink",2.5],["path","M24 24 Q24 16 32 16 Q41 16 41 24 Q41 30 34 32 V37",null,"ink",4.5],["circle",34,44,3.2,"ink"]],{"t":"rotate(14 32 34)"}]]},
    "gate": {"n":"返回标题","g":"menu","a":"tile","h":"pop","p":[["path","M10 22 V60 M54 22 V60",null,"ink",9],["path","M10 22 V60 M54 22 V60",null,"zhu",5],["path","M2 20 Q32 8 62 20 L58 26 H6Z","tile","ink",2.5],["path","M8 32 H56",null,"ink",7],["path","M8 32 H56",null,"gold",3],["rect",24,26,16,10,0,"dai","ink",1.5],["path","M4 60 H18 M46 60 H60",null,"ink",3]]},
    "music": {"n":"音频","g":"set","a":"wood","h":"sway","p":[["rect",4,24,56,18,7,"wood","ink",2.5],["path","M8 29 H56 M8 33 H56 M8 37 H56",null,"paper",1.2],["circle",14,33,2,"goldHi"],["g","ci-a",[["path","M46 8 V20",null,"ink",2.5],["path","M46 8 L56 6",null,"ink",2.5],["circle",43,50,4,"ink"],["path","M47 50 V44",null,"ink",2.5]]]]},
    "eye": {"n":"画面","g":"set","a":"patina","h":"blink","p":[["path","M4 32 Q32 6 60 32 Q32 58 4 32Z","paper","ink",2.5],["circle",32,32,11,"patina","ink",2.5],["circle",32,32,4.5,"ink"],["circle",28,28,2.2,"#ffffff"]]},
    "camera": {"n":"镜头","g":"set","a":"bronze","h":"pop","p":[["rect",6,20,40,28,5,"bronze","ink",2.5],["path","M46 28 L58 20 V48 L46 40Z","bronzeHi","ink",2.5],["circle",26,34,7,"lq","ink",2.5]]},
    "hand": {"n":"操作","g":"set","a":"cream","h":"wave","p":[["path","M20 58 Q12 44 12 34 L14 22 Q16 18 19 22 L20 30 V12 Q22 8 25 12 V28 V8 Q28 4 31 8 V28 V10 Q34 6 37 10 V30 V16 Q40 12 43 16 V40 Q42 52 36 58Z","cream","ink",2.5]]},
    "access": {"n":"辅助","g":"set","a":"jade","h":"pop","p":[["circle",32,12,6,"jade","ink",2.5],["path","M12 22 H52 M32 22 V40 L22 58 M32 40 L42 58",null,"ink",4.5],["path","M12 22 H52 M32 22 V40 L22 58 M32 40 L42 58",null,"jade",2]]},
    "voice": {"n":"语音","g":"set","a":"paper","h":"pop","p":[["path","M10 24 Q10 12 26 12 H40 Q54 12 54 24 Q54 36 40 36 H30 L18 48 L20 36 Q10 34 10 24Z","paper","ink",2.5],["path","M22 24 H42 M22 18 H36 M22 30 H34",null,"zhu",2.4]]},
    "filter": {"n":"筛选","g":"list","a":"ochre","h":"pop","p":[["path","M8 10 H56 L38 32 V52 L26 58 V32Z","ochreHi","ink",2.5]]},
    "sort": {"n":"排序","g":"list","a":"ink","h":"pop","p":[["path","M16 8 V56 M16 56 L8 46 M16 56 L24 46 M34 14 H58 M34 28 H52 M34 42 H46",null,"ink",3.5]]},
    "list": {"n":"列表","g":"list","a":"ochre","h":"pop","p":[["circle",11,15,5,"zhu","ink",2],["circle",11,32,5,"zhu","ink",2],["circle",11,49,5,"zhu","ink",2],["path","M22 15 H58 M22 32 H52 M22 49 H56",null,"ink",5]]},
    "grid": {"n":"卡片","g":"list","a":"ochre","h":"pop","p":[["rect",8,8,20,20,3,"ochreHi","ink",2.5],["rect",36,8,20,20,3,"ochreHi","ink",2.5],["rect",8,36,20,20,3,"ochreHi","ink",2.5],["rect",36,36,20,20,3,"ochreHi","ink",2.5]]},
    "mirror": {"n":"搜寻","g":"list","a":"bronze","h":"gleam","p":[["circle",26,26,18,"bronze","ink",2.5],["circle",26,26,11,"patina","ink",2],["path","M20 20 Q24 16 30 18",null,"paper",2.5],["path","M39 39 L58 58",null,"ink",9],["path","M39 39 L58 58",null,"wood",4.5]]},
    "x": {"n":"收","g":"list","a":"ink","h":"spin","p":[["path","M16 16 Q32 30 48 48",null,"ink",7],["path","M48 14 Q34 30 16 50",null,"ink",7]]},
    "check": {"n":"确认","g":"list","a":"ink","h":"pop","p":[["path","M10 34 L26 50 L56 14",null,"ink",7]]},
    "lock": {"n":"锁","g":"list","a":"cinnabar","h":"shake","p":[["path","M20 28 V20 Q20 8 32 8 Q44 8 44 20 V28",null,"ink",7],["path","M20 28 V20 Q20 8 32 8 Q44 8 44 20 V28",null,"steel",3],["rect",12,28,40,30,4,"zhu","ink",2.5],["path","M32 38 V48",null,"paper",4]]},
    "tourney": {"n":"武林大会","g":"tour","a":"jade","h":"spin","p":[["circle",32,34,24,null,"ink",8.5],["circle",32,34,24,null,"jade",5],["path","M14 54 L46 12 M50 54 L18 12",null,"ink",3.5],["path","M42 10 L50 6 L48 14Z M22 10 L14 6 L16 14Z","steelHi","ink",1.5],["path","M24 50 L18 56 M40 50 L46 56",null,"gold",4]]},
    "trophy": {"n":"奖杯","g":"tour","a":"gold","h":"bounce","p":[["path","M18 8 H46 V22 Q46 38 32 40 Q18 38 18 22Z","gold","ink",2.5],["path","M18 14 Q6 14 8 24 Q10 30 18 28 M46 14 Q58 14 56 24 Q54 30 46 28",null,"ink",2.5],["path","M28 40 H36 V48 H28Z","goldLo","ink",2.5],["path","M18 48 H46 V56 H18Z","lq","ink",2.5],["path","M24 14 Q24 26 30 32",null,"goldHi",3]]},
    "bracket": {"n":"签表","g":"tour","a":"wood","h":"pop","p":[["path","M4 10 H18 V22 H4 M4 42 H18 V54 H4 M18 16 H28 V48 H18 M28 32 H38 M46 18 V46",null,"ink",3.5],["rect",38,24,20,16,3,"gold","ink",2.5],["circle",48,32,3,"zhu"]]},
    "spring": {"n":"春","g":"season","a":"cinnabar","h":"sway","p":[["path","M4 60 Q24 44 30 26 Q34 14 50 6",null,"ink",5.5],["path","M4 60 Q24 44 30 26 Q34 14 50 6",null,"wood",2.5],["circle",20,40,5,"#f2b8c6","ink",1.5],["circle",28,40,5,"#f2b8c6","ink",1.5],["circle",24,33,5,"#f2b8c6","ink",1.5],["circle",24,40,2.5,"goldHi"],["circle",42,18,5,"#f2b8c6","ink",1.5],["circle",50,18,5,"#f2b8c6","ink",1.5],["circle",46,11,5,"#f2b8c6","ink",1.5],["circle",46,17,2.5,"goldHi"],["path","M34 30 Q40 30 42 36 Q36 36 34 30Z","jade","ink",1.5]]},
    "summer": {"n":"夏","g":"season","a":"jade","h":"sway","p":[["path","M4 46 Q32 58 60 46 L56 54 Q32 64 8 54Z","jade","ink",2.5],["path","M32 46 Q18 40 18 22 Q28 26 32 36 Q36 26 46 22 Q46 40 32 46Z","#f2b8c6","ink",2.5],["path","M32 40 Q28 24 32 12 Q36 24 32 40Z","#f7d3dc","ink",2]]},
    "autumn": {"n":"秋","g":"season","a":"ember","h":"sway","p":[["path","M32 4 L37 18 L48 12 L45 26 L60 26 L48 36 L54 46 L38 42 L34 58 H30 L26 42 L10 46 L16 36 L4 26 L19 26 L16 12 L27 18Z","ember","ink",2.5],["path","M32 18 V58",null,"zhuLo",2]]},
    "winter": {"n":"冬","g":"season","a":"indigo","h":"spin","p":[["path","M32 4 V60 M8 18 L56 46 M8 46 L56 18",null,"ink",7],["path","M32 4 V60 M8 18 L56 46 M8 46 L56 18",null,"paper",3],["path","M26 8 L32 14 L38 8 M26 56 L32 50 L38 56",null,"indigoHi",2.5]]},
  };
  // </ICON-DATA>

  const cache = new Map();
  // ---- 第九版：水墨皮肤（html.sg-ink）----
  // 指令、顶梁按钮、四季：一个毛笔字压在一圈飞白的「圆相」里（圈用该指令的主色，字用墨）。
  // 其余图标（资源、属性、装备槽……）改成「墨分五色 + 一层淡彩」：只留主色一种淡淡的颜色，其余按明暗换成墨色。
  const GLYPH = {
    develop: '垦', 'develop.land': '田', 'develop.industry': '工', 'develop.town': '坊', build: '筑',
    recruit: '兵', train: '练', search: '搜', hire: '聘', reward: '赏', appoint: '任', title: '官',
    move: '移', transport: '运', trade: '易', 'trade.buy': '买', 'trade.sell': '卖', market: '市', caravan: '商', explore: '探',
    diplomacy: '交', ally: '盟', discord: '间', persuade: '说', gift: '礼', marriage: '姻', tribute: '贡', hostage: '质',
    truce: '和', tradepact: '互', submit: '附', mission: '策', attack: '征',
    harvest: '收', stageUp: '升', month: '月', endMonth: '终',
    generals: '将', factions: '势', chronicle: '史', settings: '设', menu: '卷',
    spring: '春', summer: '夏', autumn: '秋', winter: '冬',
  };
  // 英文界面不用毛笔字：一律用小画（否则同一个按钮上会并排出现两个图标）
  const EN = () => !!(SG.I18n && SG.I18n.isEn && SG.I18n.isEn());
  const INK = '#1e1a19';
  const inkOn = () => typeof document !== 'undefined' && !!document.documentElement && document.documentElement.classList.contains('sg-ink');
  const hex3 = h => { const n = parseInt(h.slice(1), 16); return [(n >> 16) & 255, (n >> 8) & 255, n & 255]; };
  const toHex = c => '#' + c.map(v => Math.max(0, Math.min(255, Math.round(v))).toString(16).padStart(2, '0')).join('');
  const mixHex = (a, b, t) => { const x = hex3(a), y = hex3(b); return toHex(x.map((v, i) => v + (y[i] - v) * t)); };
  const lum = h => { const c = hex3(h); return (0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2]) / 255; };
  // 墨分五色：焦、浓、重、淡、清，再加纸
  // 白描：浅色面留纸，中间调一层淡墨，只有原本就很深的面才是浓墨
  const inkTone = h => { const l = lum(h); return l > 0.6 ? '#efe6d3' : l > 0.36 ? '#d2c6ad' : l > 0.16 ? '#7a7166' : INK; };
  let inkCtx = null;
  function inkColour(c) {
    if (c === 'ink') return INK;
    const h = PAL[c];
    if (!h) return /^#[0-9a-f]{6}$/i.test(c) ? inkTone(c) : c;
    const base = c.replace(/(Hi|Lo|Ink)$/, '');
    if (base === 'zhu') return mixHex(h, '#efe6d3', c === 'zhu' || c === 'zhuHi' ? 0.15 : 0);
    if (inkCtx && base === inkCtx.a) return mixHex(h, '#efe6d3', c.endsWith('Lo') ? 0.2 : 0.42);
    return inkTone(h);
  }
  function colour(c, fc) {
    if (c === null || c === undefined) return 'none';
    if (c === 'fc') return fc || 'var(--fc,#3f7f4a)';
    if (inkCtx) return inkColour(c);
    return PAL[c] || c;
  }
  // 圆相：一笔起重收轻、留一个缺口；每个图标的起笔角度、缺口、粗细都由它的名字定（同一个图标永远一样）
  function hashStr(s) { let h = 2166136261; for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); } return h >>> 0; }
  function rngOf(seed) { let x = seed || 7; return () => { x ^= x << 13; x ^= x >>> 17; x ^= x << 5; return ((x >>> 0) % 100000) / 100000; }; }
  function ensoPath(id) {
    const R = rngOf(hashStr(id));
    const a0 = -2.2 + (R() - 0.5) * 0.8, span = Math.PI * 2 * (0.78 + R() * 0.1), ph = R() * 6.28, W = 5.2 + R() * 1.6, N = 56;
    const out = [], inn = [];
    for (let i = 0; i <= N; i++) {
      const t = i / N, a = a0 + span * t;
      const r = 25 + Math.sin(t * 9 + ph) * 0.7 + (t < 0.08 ? (0.08 - t) * 8 : 0);
      const w = 0.7 + W * Math.min(1, t / 0.05) * Math.pow(1 - t, 0.55) * (0.9 + 0.2 * Math.sin(t * 23 + ph));
      const c = Math.cos(a), s = Math.sin(a);
      out.push((32 + c * (r + w / 2)).toFixed(1) + ' ' + (32 + s * (r + w / 2)).toFixed(1));
      inn.push((32 + c * (r - w / 2)).toFixed(1) + ' ' + (32 + s * (r - w / 2)).toFixed(1));
    }
    // 飞白：尾段里三道细丝
    let dry = '';
    for (let k = 0; k < 3; k++) {
      const off = -1.6 + k * 1.6, t0 = 0.45 + R() * 0.15, t1 = 0.92 + R() * 0.06;
      const p = [];
      for (let i = 0; i <= 14; i++) { const t = t0 + (t1 - t0) * i / 14, a = a0 + span * t, r = 25 + Math.sin(t * 9 + ph) * 0.7 + off; p.push((32 + Math.cos(a) * r).toFixed(1) + ' ' + (32 + Math.sin(a) * r).toFixed(1)); }
      dry += 'M' + p.join(' L');
    }
    return { body: 'M' + out.join(' L') + ' L' + inn.reverse().join(' L') + 'Z', dry };
  }
  function glyphBody(id, d) {
    let acc = PAL[d.a] || (/^#[0-9a-f]{6}$/i.test(d.a || '') ? d.a : '#8a8279');
    acc = lum(acc) > 0.62 ? '#7a7166' : mixHex(acc, '#3b3531', 0.12);
    const e = ensoPath(id);
    return '<circle class="ig-w" cx="32" cy="32" r="22" fill="' + acc + '" opacity=".13"/>' +
      '<path class="ig-r" d="' + e.body + '" fill="' + acc + '" opacity=".92"/>' +
      '<path class="ig-d" d="' + e.dry + '" fill="none" stroke="' + acc + '" stroke-width=".8" opacity=".55" stroke-dasharray="5 2 9 3"/>' +
      '<g class="ci-a"><text class="ig-g" x="32" y="46.5" font-size="40" text-anchor="middle" stroke="none" font-family="SG Brush,SG Kai,STKaiti,KaiTi,serif" fill="' + INK + '">' + GLYPH[id] + '</text></g>';
  }
  const r2 = v => (typeof v === 'number' ? String(Math.round(v * 100) / 100) : String(v));
  function styleOf(fill, stroke, width, o, fc) {
    let s = ' fill="' + colour(fill, fc) + '"';
    if (stroke) s += ' stroke="' + colour(stroke, fc) + '" stroke-width="' + r2(width || 1) + '"';
    if (o) {
      if (o.op !== undefined) s += ' opacity="' + r2(o.op) + '"';
      if (o.dash) s += ' stroke-dasharray="' + o.dash + '"';
    }
    return s;
  }
  const escText = t => String(t).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  function prim(p, fc) {
    switch (p[0]) {
      case 'path': return '<path d="' + p[1] + '"' + styleOf(p[2], p[3], p[4], p[5], fc) + '/>';
      case 'circle': return '<circle cx="' + r2(p[1]) + '" cy="' + r2(p[2]) + '" r="' + r2(p[3]) + '"' + styleOf(p[4], p[5], p[6], p[7], fc) + '/>';
      case 'ellipse': return '<ellipse cx="' + r2(p[1]) + '" cy="' + r2(p[2]) + '" rx="' + r2(p[3]) + '" ry="' + r2(p[4]) + '"' + styleOf(p[5], p[6], p[7], p[8], fc) + '/>';
      case 'rect': return '<rect x="' + r2(p[1]) + '" y="' + r2(p[2]) + '" width="' + r2(p[3]) + '" height="' + r2(p[4]) + '"' + (p[5] ? ' rx="' + r2(p[5]) + '"' : '') + styleOf(p[6], p[7], p[8], p[9], fc) + '/>';
      case 'text': return '<text x="' + r2(p[1]) + '" y="' + r2(p[2]) + '" font-size="' + r2(p[3]) + '" text-anchor="middle" stroke="none" font-family="SG Brush,SG Kai,STKaiti,Kaiti SC,KaiTi,Noto Serif SC,serif" fill="' + colour(p[5], fc) + '">' + escText(p[4]) + '</text>';
      case 'g': {
        const o = p[3] || {};
        let s = '<g' + (p[1] ? ' class="' + p[1] + '"' : '') + (o.t ? ' transform="' + o.t + '"' : '') + (o.op !== undefined ? ' opacity="' + r2(o.op) + '"' : '') + '>';
        for (const c of p[2]) s += prim(c, fc);
        return s + '</g>';
      }
      default: return '';
    }
  }
  function realId(id) { return DEFS[id] ? id : ALIAS[id] && DEFS[ALIAS[id]] ? ALIAS[id] : /^gr\./.test(id) && SG.JadeArt && SG.JadeArt.has(id) ? id : null; }

  const UIIcons = {
    PAL, ALIAS,
    def(id, d) {
      if (typeof id !== 'string' || !id || !d || !Array.isArray(d.p)) throw new Error('SG.UIIcons.def: bad icon ' + id);
      DEFS[id] = d;
      for (const k of Array.from(cache.keys())) if (k.indexOf(id + '|') === 0) cache.delete(k);
      try { if (SG.Reg && SG.Reg.icons) SG.Reg.icons.def(id, d); } catch (e) { /* 忽略 */ }
      return d;
    },
    has(id) { return !!realId(id); },
    // 水墨皮肤下用毛笔字的图标（旁边可配一个小画：svg(id, size, { pict: true })）
    glyphOf(id) { const r = realId(id); return r && inkOn() && !EN() ? GLYPH[r] || null : null; },
    accent(id) { const r = realId(id); const a = r ? DEFS[r].a : null; return (a && (PAL[a] || (/^#[0-9a-f]{6}$/i.test(a) ? a : null))) || '#8a8279'; },
    alias(id) { return realId(id); },
    get(id) { const r = realId(id); return r ? DEFS[r] : null; },
    list(group) { return Object.keys(DEFS).filter(k => !group || DEFS[k].g === group); },
    names() { const o = {}; for (const k of Object.keys(DEFS)) o[k] = DEFS[k].n; return o; },
    // 悬停微动画名 → 各图标（CSS 类 .ico-h-<名> 作用在 <g class="ci-a">）
    anims() { const o = {}; for (const k of Object.keys(DEFS)) o[k] = DEFS[k].h; return o; },
    svg(id, size, opts) {
      opts = opts || {};
      const rid = realId(id) || 'help';
      // 手绘图标（art/icons.webp）优先；只有收 / 勾这类记号还用线条
      if (!opts.plain && SG.JadeArt && SG.JadeArt.has(rid)) {
        const k2 = 'pt|' + rid + '|' + (size || '') + '|' + (opts.cls || '') + '|' + (opts.title || ''), h2 = cache.get(k2);
        if (h2) return h2;
        const s2 = '<svg class="ico ico-pt ico-' + rid.replace(/\./g, '-') + (opts.cls ? ' ' + opts.cls : '') + '" viewBox="0 0 64 64"' + (size ? ' width="' + size + '" height="' + size + '"' : '') + ' xmlns="http://www.w3.org/2000/svg"' +
          (opts.title ? ' role="img" aria-label="' + escText(opts.title) + '"' : ' aria-hidden="true" focusable="false"') + '>' + SG.JadeArt.inner(rid) + '</svg>';
        if (cache.size > 2000) cache.clear();
        cache.set(k2, s2);
        return s2;
      }
      const ink = !opts.plain && inkOn();
      const key = rid + '|' + (size || '') + '|' + (opts.cls || '') + '|' + (opts.fc || '') + '|' + (opts.title || '') + (ink ? '|ink' : '') + (opts.pict ? '|p' : EN() ? '|en' : '');
      const hit = cache.get(key);
      if (hit) return hit;
      const d = DEFS[rid];
      let body = '';
      const glyph = ink && !opts.pict && !EN() && GLYPH[rid];
      if (glyph) body = glyphBody(rid, d);
      else {
        inkCtx = ink ? { a: d.a } : null;
        try { for (const p of d.p) body += prim(p, opts.fc); } finally { inkCtx = null; }
      }
      const sz = size ? ' width="' + size + '" height="' + size + '"' : '';
      const s = '<svg class="ico ico-' + rid.replace(/\./g, '-') + (d.h ? ' ico-h-' + d.h : '') + (glyph ? ' ico-glyph' : ink ? ' ico-inkwash' : '') + (opts.cls ? ' ' + opts.cls : '') + '" viewBox="0 0 64 64"' + sz + (ink && !opts.pict && GLYPH[rid] ? ' data-gi="' + rid + '"' : '') + (glyph ? ' data-no-i18n=""' : '') +
        ' xmlns="http://www.w3.org/2000/svg" overflow="visible" stroke-linejoin="round" stroke-linecap="round"' +
        (opts.title ? ' role="img" aria-label="' + escText(opts.title) + '"' : ' aria-hidden="true" focusable="false"') + '>' + body + '</svg>';
      if (cache.size > 2000) cache.clear();
      cache.set(key, s);
      return s;
    },
    el(id, size, opts) {
      if (typeof document === 'undefined') return null;
      const t = document.createElement('template');
      t.innerHTML = UIIcons.svg(id, size, opts);
      return t.content.firstElementChild;
    },
    // 导出（Unity UIIcons.g.cs 用）：{ id: def }（不含别名）
    export() { return JSON.parse(JSON.stringify({ PAL, ALIAS, DEFS })); },
  };
  try { if (SG.Reg && SG.Reg.icons) for (const k of Object.keys(DEFS)) if (!SG.Reg.icons.has(k)) SG.Reg.icons.def(k, DEFS[k]); } catch (e) { /* 忽略 */ }
  SG.UIIcons = UIIcons;
  // 随时切换语言：把页面上已有的毛笔字图标 / 小画就地换过来
  try {
    if (SG.Events && SG.Events.on && typeof document !== 'undefined') SG.Events.on('lang', () => {
      for (const e of document.querySelectorAll('svg.ico[data-gi]')) {
        const n = UIIcons.el(e.getAttribute('data-gi'), +e.getAttribute('width') || null);
        if (!n) continue;
        for (const c of e.classList) if (!/^ico(-|$)/.test(c)) n.classList.add(c);
        e.replaceWith(n);
      }
    });
  } catch (e) { /* 忽略 */ }
})();
