# Officers, periods and ruler difficulty

The roster has 1281 people: 852 from before and 429 new ones (343 in China, 86 elsewhere). Nobody was removed or renamed, so saves keep loading.

## How new officers enter a game

- `js/people-data.js` holds the new people; `js/periods-data.js` holds the five China periods; `js/debuts.js` brings people in; `js/difficulty.js` rates the rulers.
- In a new game each person appears in the year they really entered service. The month follows from the name, so a seed always plays the same. They join the first person on their list who still serves somewhere (father, patron, lord), at home if their lord owns it; a realm with more than 8 + 4 × cities officers only takes relatives. If nobody on the list is left they wait at home as a free officer to be found by searching.
- Saves from before keep their old roster and stats: the field `debuts` is missing there and nothing is added.
- The game has no natural deaths, so somebody who starts a period can outlive their historical year of death. Nobody enters after it.

## Research and its limits

Names, dates and deeds were checked with web searches (result texts and summaries). The source pages themselves could not be opened from the work environment, so the chapter given for each person says where the biography stands; it was not re-read line by line. Years marked “c.” are estimates, “?” means the sources do not say. People without a findable source were dropped. Abbreviations: SGZ = 三国志 (with Pei Songzhi’s notes), HHS = 后汉书, JS = 晋书, ZZTJ = 资治通鉴.

## Stat scale

The same scale for every culture, set by deeds:

| Value | Meaning | How many |
| --- | --- | --- |
| 100 | One person per skill | 1 each |
| 95–99 | Defined the art for an era | at most about 1 % |
| 90–94 | Best of a generation in their nation | at most 3–4 % |
| 80–89 | Proven by victories, plans or reforms on record | up to a sixth |
| 70–79 | Sound professional | |
| 60–69 | Competent | |
| 40–50 | Not their field | |
| under 40 | Known weakness, or never did it | |

Everybody’s best skill is at least 60, so everyone is good for something. Famous but untested names stay below people with results. A sum above 250 is reserved for about ten people.

Result over all 1281 people:

| | ≥ 95 | ≥ 90 | ≥ 80 | ≥ 70 |
| --- | --- | --- | --- | --- |
| War | 7 | 41 | 205 | 555 |
| Intellect | 10 | 44 | 244 | 523 |
| Politics | 3 | 29 | 174 | 411 |

182 of the 852 older officers changed; the average change is 10.8 points over the three skills. Traits of older officers did not change.

### The 40 largest changes

| Officer | Before | Now | Reason |
| --- | --- | --- | --- |
| 朱符 Zhu Fu | 36 / 40 / 22 | 42 / 42 / 60 | Taxed yellowfish until his province rose |
| 虞褒 Yu Bao | 42 / 40 / 24 | 46 / 60 / 34 | Tax man of Zhu Fu |
| 李儒 Li Ru | 20 / 90 / 80 | 24 / 82 / 60 | His brilliance is the novel; history gives him one poisoning |
| 沙摩柯 Sha Moke | 90 / 20 / 10 | 84 / 30 / 26 | King of the Wuxi tribes who came for Liu Bei |
| 马克西明 Maximinus Thrax | 96 / 32 / 22 | 92 / 44 / 36 | First soldier to rise from the ranks to the purple |
| 步骘 Bu Zhi | 40 / 92 / 88 | 60 / 86 / 86 | Took Jiao Province with a thousand archers |
| 张燕 Zhang Yan | 80 / 56 / 40 | 80 / 66 / 56 | Led the Black Mountain hosts and gave up at the right time |
| 盘盘 Hun Panpan | 38 / 42 / 46 | 44 / 48 / 60 | King of Funan who left rule to his general |
| 钟繇 Zhong Yao | 20 / 76 / 90 | 40 / 78 / 92 | Rebuilt Chang'an and supplied Guandu with horses |
| 陶谦 Tao Qian | 40 / 58 / 72 | 56 / 58 / 66 | Kept Xu rich until he trusted the wrong men |
| 满宠 Man Chong | 56 / 82 / 78 | 74 / 86 / 78 | Moved and held Hefei against Sun Quan for years |
| 金旋 Jin Xuan | 56 / 40 / 40 | 62 / 46 / 50 | Fell defending Wuling |
| 公孙恭 Gongsun Gong | 30 / 34 / 44 | 30 / 40 / 60 | Quiet regent of Liaodong |
| 蔡琰 Cai Yan | 10 / 94 / 80 | 10 / 88 / 64 | Wrote a lost library down from memory |
| 阿尔达希尔 Ardashir I | 96 / 96 / 93 | 90 / 88 / 86 | Founder of an empire, but not better than everyone at everything |
| 郭图 Guo Tu | 28 / 78 / 66 | 32 / 72 / 56 | His advice helped lose Guandu |
| 夏侯惇 Xiahou Dun | 90 / 60 / 62 | 84 / 62 / 74 | Often beaten in battle; his strength was dams, farms and trust |
| 臧霸 Zang Ba | 82 / 56 / 44 | 84 / 62 / 56 | Ran the coast of Qing and Xu for twenty years |
| 赵范 Zhao Fan | 50 / 46 / 52 | 48 / 52 / 64 | Governor of Guiyang who tried a marriage pact |
| 於畀留 Eo Biryu | 54 / 54 / 42 | 56 / 54 / 60 | In-law of the Goguryeo court |
| 士武 Shi Wu | 58 / 42 / 48 | 60 / 46 / 62 | Governor of Nanhai |
| 卡皮拉尔 Kapilar | 14 / 90 / 58 | 14 / 84 / 72 | Poet who raised a dead friend's daughters |
| 审配 Shen Pei | 58 / 80 / 72 | 66 / 76 / 78 | Held Ye through a flood siege of half a year |
| 许攸 Xu You | 20 / 86 / 62 | 20 / 84 / 46 | One decisive tip at Wuchao, greedy in office |
| 袁术 Yuan Shu | 60 / 62 / 56 | 58 / 62 / 40 | Wasted the richest province in two years |
| 公孙瓒 Gongsun Zan | 84 / 62 / 58 | 86 / 62 / 42 | White Horse riders; hated by his own people at the end |
| 糜芳 Mi Fang | 56 / 38 / 40 | 62 / 42 / 48 | Governor who opened Jiangling |
| 陈登 Chen Deng | 52 / 86 / 84 | 70 / 86 / 84 | Beat Sun Ce's army twice at Guangling |
| 程昱 Cheng Yu | 46 / 90 / 82 | 60 / 90 / 78 | Held three cities with a few hundred men |
| 儋萌 Dan Meng | 50 / 34 / 38 | 62 / 38 / 40 | Fell in a fight at his own banquet |
| 混盘况 Hun Panhuang | 44 / 90 / 70 | 50 / 84 / 76 | Took seven towns by setting them against each other |
| 神功皇后 Empress Jingu | 93 / 92 / 81 | 82 / 86 / 82 | Legendary regent; the source is a chronicle of wonders |
| 帛延 Bo Yan | 10 / 92 / 52 | 10 / 82 / 60 | Translator at Luoyang |
| 黄权 Huang Quan | 46 / 86 / 82 | 60 / 84 / 82 | Judged the Hanzhong and Yiling campaigns correctly |
| 耿武 Geng Wu | 58 / 50 / 52 | 60 / 52 / 64 | Barred the gate to Yuan Shao |
| 笮融 Ze Rong | 56 / 52 / 30 | 60 / 58 / 36 | Warlord who built the first great Buddhist temple |
| 薛礼 Xue Li | 58 / 46 / 40 | 62 / 50 / 48 | Fought beside Liu Yao at Moling |
| 陆康 Lu Kang | 44 / 72 / 76 | 56 / 72 / 80 | Held Lujiang against Sun Ce for two years |
| 刘度 Liu Du | 40 / 44 / 56 | 44 / 48 / 64 | Governor who gave way in time |
| 张津 Zhang Jin | 52 / 46 / 38 | 60 / 48 / 44 | Fought Liu Biao year after year |

### Totals by region (world map, average War / Intellect / Politics)

| Region | Officers | Before | Now |
| --- | --- | --- | --- |
| China | 111 | 66 / 58 / 52 | 67 / 58 / 52 |
| Liaodong and Korea | 33 | 59 / 61 / 60 | 59 / 61 / 61 |
| Japan | 12 | 53 / 63 / 60 | 53 / 63 / 60 |
| Northern steppe | 26 | 72 / 56 / 51 | 72 / 56 / 51 |
| Tarim basin | 17 | 68 / 57 / 57 | 67 / 57 / 57 |
| Jiaozhou and Southeast Asia | 20 | 58 / 55 / 53 | 60 / 56 / 57 |
| Northern India and Kushan | 19 | 61 / 62 / 64 | 61 / 62 / 64 |
| Southern India | 20 | 66 / 67 / 67 | 66 / 66 / 66 |
| Persia and the Caucasus | 23 | 60 / 61 / 60 | 60 / 61 / 61 |
| Arabia and Mesopotamia | 30 | 65 / 61 / 62 | 65 / 60 / 62 |
| Africa | 14 | 69 / 62 / 63 | 69 / 61 / 63 |
| Rome | 51 | 60 / 65 / 65 | 60 / 65 / 65 |
| Northern Europe | 30 | 73 / 54 / 50 | 73 / 54 / 50 |

Realm averages moved by three points or less, except these:

- 公孙瓒 Gongsun Zan: 76 / 54 / 49 → 76 / 53 / 45
- 陶谦 Tao Qian: 54 / 58 / 61 → 61 / 60 / 63
- 韩馥 Han Fu: 53 / 46 / 48 → 53 / 47 / 52
- 陆康 Lu Kang: 32 / 74 / 75 → 38 / 74 / 77
- 朱符 Zhu Fu: 45 / 42 / 32 → 50 / 48 / 47
- 扶南 Funan: 64 / 66 / 62 → 66 / 66 / 67

## Five periods in the China mode

The first is the scenario the game always had, unchanged in cities, owners and starting officers (only the stats were rebalanced). Twelve officers who were children in 190 still stand in it, because old links and saves depend on it.

Thirty-eight cities stand for whole provinces, so some seats are approximate: Han Sui’s Jincheng is Wuwei, Gao Ding’s Yuexi is Yunnan, and Zhao Wei’s revolt in Ba is Yong’an. Liaodong has no city on this map, so the Gongsun family rules only on the world map.

Test a period with `?period=200` (the China ruler screen then opens on it) or `?start=liubei&period=208` (straight into the game).

### 190 · 董卓专横 Dong Zhuo's Tyranny

Dong Zhuo has set a boy on the throne. The lords east of the passes rise against him, and the empire comes apart. Start: 190-1. 111 officers serve; 51 can be found by searching.

| Ruler | Cities | Officers |
| --- | --- | --- |
| 董卓 Dong Zhuo | 2: Luoyang, Chang'an | 14 |
| 袁绍 Yuan Shao | 1: Nanpi | 12 |
| 曹操 Cao Cao | 1: Chenliu | 7 |
| 刘备 Liu Bei | 1: Pingyuan | 4 |
| 孙坚 Sun Jian | 1: Changsha | 7 |
| 袁术 Yuan Shu | 2: Wan, Runan | 7 |
| 公孙瓒 Gongsun Zan | 1: Beiping | 5 |
| 刘表 Liu Biao | 3: Xiangyang, Jiangxia, Jiangling | 8 |
| 刘焉 Liu Yan | 3: Zitong, Chengdu, Jiangzhou | 8 |
| 马腾 Ma Teng | 2: Tianshui, Wuwei | 6 |
| 陶谦 Tao Qian | 2: Xiaopei, Xiapi | 6 |
| 孔融 Kong Rong | 1: Beihai | 3 |
| 韩馥 Han Fu | 1: Ye | 4 |
| 张鲁 Zhang Lu | 1: Hanzhong | 5 |
| 张杨 Zhang Yang | 1: Jinyang | 3 |
| 刘繇 Liu Yao | 2: Jianye, Wu | 5 |
| 陆康 Lu Kang | 1: Lujiang | 2 |
| 孟获 Meng Huo | 2: Jianning, Yunnan | 5 |
| free | 10: Puyang, Xuchang, Shouchun, Guangling, Kuaiji, Wuling, Lingling, Guiyang, Yuzhang, Yong'an | |

### 200 · 官渡之战 Guandu

Cao Cao holds the emperor at Xu, Yuan Shao looks south across the Yellow River, Liu Bei has seized Xu Province, and Sun Ce sweeps the lands east of the river. Start: 200-1. 188 officers serve; 43 can be found by searching.

| Ruler | Cities | Officers |
| --- | --- | --- |
| 曹操 Cao Cao | 9: Puyang, Chenliu, Xuchang, Luoyang, Chang'an, Wan, Runan, Shouchun, Guangling | 54 |
| 袁绍 Yuan Shao | 6: Beiping, Nanpi, Jinyang, Ye, Pingyuan, Beihai | 28 |
| 刘备 Liu Bei | 2: Xiaopei, Xiapi | 10 |
| 孙策 Sun Ce | 5: Lujiang, Jianye, Wu, Kuaiji, Yuzhang | 33 |
| 刘表 Liu Biao | 3: Xiangyang, Jiangxia, Jiangling | 20 |
| 张羡 Zhang Xian | 4: Changsha, Wuling, Lingling, Guiyang | 5 |
| 刘璋 Liu Zhang | 5: Zitong, Chengdu, Jiangzhou, Jianning, Yunnan | 21 |
| 赵韪 Zhao Wei | 1: Yong'an | 2 |
| 张鲁 Zhang Lu | 1: Hanzhong | 5 |
| 马腾 Ma Teng | 1: Tianshui | 5 |
| 韩遂 Han Sui | 1: Wuwei | 5 |

Standing between rulers: Cao Cao–Yuan Shao −45, Cao Cao–Liu Bei −50, Yuan Shao–Liu Bei +30, Cao Cao–Sun Ce +5, Cao Cao–Liu Biao −25, Yuan Shao–Liu Biao +25, Sun Ce–Liu Biao −45, Liu Biao–Zhang Xian −50, Cao Cao–Zhang Xian +25, Liu Zhang–Zhao Wei −50, Liu Zhang–Zhang Lu −45, Ma Teng–Han Sui −10, Cao Cao–Ma Teng +15.

### 208 · 赤壁之战 Red Cliffs

Cao Cao has taken Jing Province and sails down the Yangtze. Sun Quan weighs war, Liu Bei falls back to Jiangxia, and Zhuge Liang crosses the river to ask for help. Start: 208-10. 219 officers serve; 17 can be found by searching.

| Ruler | Cities | Officers |
| --- | --- | --- |
| 曹操 Cao Cao | 19: Beiping, Nanpi, Jinyang, Ye, Pingyuan, Beihai, Puyang, Chenliu, Xiaopei, Xiapi, Xuchang, Luoyang, Chang'an, Wan, Runan, Shouchun, Guangling, Xiangyang, Jiangling | 98 |
| 孙权 Sun Quan | 5: Lujiang, Jianye, Wu, Kuaiji, Yuzhang | 43 |
| 刘备 Liu Bei | 1: Jiangxia | 21 |
| 韩玄 Han Xuan | 1: Changsha | 3 |
| 金旋 Jin Xuan | 1: Wuling | 2 |
| 赵范 Zhao Fan | 1: Guiyang | 1 |
| 刘度 Liu Du | 1: Lingling | 1 |
| 刘璋 Liu Zhang | 6: Zitong, Chengdu, Jiangzhou, Yong'an, Jianning, Yunnan | 30 |
| 张鲁 Zhang Lu | 1: Hanzhong | 5 |
| 马超 Ma Chao | 1: Tianshui | 11 |
| 韩遂 Han Sui | 1: Wuwei | 4 |

Allied at the start: Sun Quan and Liu Bei (18 months).

Standing between rulers: Cao Cao–Sun Quan −45, Cao Cao–Liu Bei −60, Sun Quan–Liu Bei +45, Cao Cao–Ma Chao −15, Cao Cao–Liu Zhang +10, Liu Zhang–Zhang Lu −50, Ma Chao–Han Sui +15, Cao Cao–Han Xuan +20, Cao Cao–Jin Xuan +25, Liu Bei–Han Xuan −15, Cao Cao–Han Sui +5.

### 221 · 三国鼎立 Three Kingdoms

Cao Pi has ended the Han and Liu Bei takes the throne at Chengdu. The army that means to avenge Guan Yu gathers above the Three Gorges while Sun Quan moves to Wuchang. Start: 221-5. 192 officers serve; 7 can be found by searching.

| Ruler | Cities | Officers |
| --- | --- | --- |
| 曹丕 Cao Pi | 19: Beiping, Nanpi, Jinyang, Ye, Pingyuan, Beihai, Puyang, Chenliu, Xiaopei, Xiapi, Xuchang, Luoyang, Chang'an, Tianshui, Wan, Runan, Shouchun, Guangling, Xiangyang | 84 |
| 治元多 Zhi Yuanduo | 1: Wuwei | 2 |
| 孙权 Sun Quan | 11: Lujiang, Jianye, Wu, Kuaiji, Jiangxia, Jiangling, Changsha, Wuling, Lingling, Guiyang, Yuzhang | 42 |
| 刘备 Liu Bei | 6: Hanzhong, Zitong, Chengdu, Jiangzhou, Yong'an, Jianning | 58 |
| 高定 Gao Ding | 1: Yunnan | 6 |

Standing between rulers: Cao Pi–Liu Bei −60, Sun Quan–Liu Bei −55, Cao Pi–Sun Quan +10, Liu Bei–Gao Ding −40, Cao Pi–Zhi Yuanduo −45, Sun Quan–Gao Ding +20.

### 257 · 三国末年 The Last Years

Zhuge Dan holds Shouchun against Sima Zhao and Wu marches to his aid. Jiang Wei strikes north through the Luo valley as the age draws to its end. Start: 257-5. 104 officers serve; 1 can be found by searching.

| Ruler | Cities | Officers |
| --- | --- | --- |
| 司马昭 Sima Zhao | 19: Beiping, Nanpi, Jinyang, Ye, Pingyuan, Beihai, Puyang, Chenliu, Xiaopei, Xiapi, Xuchang, Luoyang, Chang'an, Tianshui, Wuwei, Wan, Runan, Guangling, Xiangyang | 48 |
| 诸葛诞 Zhuge Dan | 1: Shouchun | 7 |
| 刘禅 Liu Shan | 7: Hanzhong, Zitong, Chengdu, Jiangzhou, Yong'an, Jianning, Yunnan | 28 |
| 孙亮 Sun Liang | 11: Lujiang, Jianye, Wu, Kuaiji, Jiangxia, Jiangling, Changsha, Wuling, Lingling, Guiyang, Yuzhang | 21 |

Allied at the start: Liu Shan and Sun Liang (24 months), Zhuge Dan and Sun Liang (18 months).

Standing between rulers: Sima Zhao–Zhuge Dan −70, Sima Zhao–Liu Shan −60, Sima Zhao–Sun Liang −50, Liu Shan–Sun Liang +50, Zhuge Dan–Sun Liang +45, Zhuge Dan–Liu Shan +10.

### Events on their date

They use the event kinds the game already has and happen with a chance in any China game that reaches the date: 219-08 flood at Xiangyang and Wan; 223-04 plague at Jiangling and Xiangyang; 228-05 drought at Luoyang and Chenliu and Xuchang; 235-01 plague at Luoyang; 242-03 plague at Jianye and Wu; 253-06 plague at Shouchun and Lujiang; 258-05 drought at Shouchun and Runan.

## Difficulty of a ruler

`SG.Difficulty.of(g, f)` looks only at the starting position, so the rating is the same every time. The score is a weighted sum of seven parts, each roughly −3 (bad) to +2 (good):

| Part | Weight | Formula |
| --- | --- | --- |
| Army | 0.5 | ln(own force ÷ neighbours’ force). Force = troops an officer can lead × (0.55 + War ÷ 220). The strongest neighbour counts in full, the others 35 %. A great realm’s force counts in full within two roads of the border and 20 % beyond. Hatred raises it up to × 1.4, friendship lowers it to × 0.6, an ally counts 15 %. |
| Officers | 0.75 | (best skill of the top three 60 %, of the top five 40 % − 72) ÷ 14 + ln(number ÷ 8) ÷ 2 |
| Cities | 0.75 | ln(cities ÷ 2.5) |
| Economy | 0.15 | ln(own yearly income ÷ that of the richest hostile neighbour) |
| Position | 0.25 | 0.9 − 0.45 per hostile neighbour + 0.9 × share of cities behind the front; 1.5 with no hostile neighbour |
| Room to grow | 0.8 | 0.4 per free city next door, at most 1.2 |
| Loyalty | 0.5 | −2 × share of officers below 70 loyalty |

Steps: ≥ 2.5 坦途 Smooth, ≥ 0.8 顺势 Favoured, ≥ -0.4 均势 Even, ≥ -1.5 艰难 Hard, below that 绝境 Desperate. Time pressure is inside the economy and position parts. The sentence shown to the player names the part that differs most from the period’s average.

The weights were checked against campaigns played only by the computer (15 years, 16 seeds per China period, 20 for the world; kept in `tests/refs/difficulty-sim.json`). “Result” below runs from about −0.6 (always lost at once) to 3.6 (always survives and grows).

| Period | Rulers | Rank correlation of score and result |
| --- | --- | --- |
| 190 Dong Zhuo's Tyranny | 18 | 0.73 |
| 200 Guandu | 11 | 0.85 |
| 208 Red Cliffs | 11 | 0.69 |
| 221 Three Kingdoms | 5 | 0.80 |
| 257 The Last Years | 4 | 0.40 |
| World map | 70 | 0.52 |

257 has only four rulers, so its number says little. On the world map distance and luck weigh more: some realms at the edge (Parthia, Marcomanni, Baquates) do better than their start suggests, because nobody comes for them.

### 190 Dong Zhuo's Tyranny

| Ruler | Rating | Reason shown | Score | Result |
| --- | --- | --- | --- | --- |
| 董卓 Dong Zhuo | 2 Favoured | Able officers for war and state | 1.08 | 1.7 |
| 刘表 Liu Biao | 2 Favoured | Many cities and deep reserves | 0.99 | 2.0 |
| 孙坚 Sun Jian | 2 Favoured | Few officers, but good ones | 0.98 | 3.1 |
| 刘焉 Liu Yan | 2 Favoured | Many cities and deep reserves | 0.94 | 1.1 |
| 刘繇 Liu Yao | 3 Even | Few officers fit to command alone | 0.59 | 0.4 |
| 陶谦 Tao Qian | 3 Even | Enemies on every side: 7 houses at the border | 0.43 | 0.6 |
| 袁绍 Yuan Shao | 3 Even | Only one city. The officers' loyalty is shaky | 0.36 | 1.7 |
| 孟获 Meng Huo | 3 Even | Poorer than the neighbours; delay hurts | 0.35 | 0.7 |
| 马腾 Ma Teng | 3 Even | Poorer than the neighbours; delay hurts | 0.28 | 2.2 |
| 曹操 Cao Cao | 3 Even | Only one city. Enemies on every side: 5 houses at the border | -0.13 | 1.3 |
| 袁术 Yuan Shu | 4 Hard | The neighbour Dong Zhuo fields stronger armies | -0.48 | 0.8 |
| 公孙瓒 Gongsun Zan | 4 Hard | One lone city, with mighty Yuan Shao next door | -0.86 | -0.2 |
| 刘备 Liu Bei | 4 Hard | Only one city. Enemies on every side: 5 houses at the border | -1.04 | 1.2 |
| 张鲁 Zhang Lu | 5 Desperate | One lone city, with mighty Dong Zhuo next door | -1.73 | 0.6 |
| 孔融 Kong Rong | 5 Desperate | Only one city. Only 3 officers to call on | -2.28 | -0.1 |
| 韩馥 Han Fu | 5 Desperate | Only one city. Few officers fit to command alone | -2.83 | -0.6 |
| 张杨 Zhang Yang | 5 Desperate | Only one city. Only 3 officers to call on | -3.33 | -0.6 |
| 陆康 Lu Kang | 5 Desperate | Only one city. Only 2 officers to call on | -3.75 | -0.6 |

### 200 Guandu

| Ruler | Rating | Reason shown | Score | Result |
| --- | --- | --- | --- | --- |
| 刘璋 Liu Zhang | 2 Favoured | Stronger armies than any neighbour | 2.40 | 2.5 |
| 孙策 Sun Ce | 2 Favoured | Able officers for war and state | 2.16 | 2.4 |
| 曹操 Cao Cao | 2 Favoured | Many cities and deep reserves | 2.01 | 3.1 |
| 袁绍 Yuan Shao | 2 Favoured | Able officers for war and state | 1.71 | 2.3 |
| 刘表 Liu Biao | 3 Even | Enemies on every side: 4 houses at the border | 0.60 | 0.2 |
| 刘备 Liu Bei | 3 Even | The neighbour Cao Cao fields stronger armies | -0.18 | 0.6 |
| 韩遂 Han Sui | 4 Hard | Only one city. Few officers fit to command alone | -0.58 | 0.3 |
| 马腾 Ma Teng | 4 Hard | Only one city. Poorer than the neighbours; delay hurts | -0.70 | -0.6 |
| 张羡 Zhang Xian | 4 Hard | Few officers fit to command alone | -0.79 | 0.3 |
| 张鲁 Zhang Lu | 5 Desperate | Only one city. Few officers fit to command alone | -1.66 | -0.0 |
| 赵韪 Zhao Wei | 5 Desperate | Only one city. Only 2 officers to call on | -4.26 | -0.6 |

### 208 Red Cliffs

| Ruler | Rating | Reason shown | Score | Result |
| --- | --- | --- | --- | --- |
| 曹操 Cao Cao | 1 Smooth | Many cities and deep reserves | 2.69 | 3.5 |
| 刘璋 Liu Zhang | 2 Favoured | Able officers for war and state | 1.82 | 2.7 |
| 孙权 Sun Quan | 2 Favoured | Able officers for war and state | 1.75 | 2.2 |
| 刘备 Liu Bei | 3 Even | Only one city. Poorer than the neighbours; delay hurts | -0.20 | 1.1 |
| 马超 Ma Chao | 4 Hard | Only one city. Poorer than the neighbours; delay hurts | -0.71 | -0.4 |
| 韩遂 Han Sui | 4 Hard | Only one city. Few officers fit to command alone | -1.27 | -0.3 |
| 张鲁 Zhang Lu | 5 Desperate | One lone city, with mighty Cao Cao next door | -2.06 | -0.4 |
| 韩玄 Han Xuan | 5 Desperate | Only one city. Only 3 officers to call on | -3.74 | -0.5 |
| 刘度 Liu Du | 5 Desperate | Only one city. No officers but the ruler | -4.07 | -0.3 |
| 赵范 Zhao Fan | 5 Desperate | Only one city. No officers but the ruler | -4.78 | -0.6 |
| 金旋 Jin Xuan | 5 Desperate | Only one city. Only 2 officers to call on | -5.10 | -0.0 |

### 221 Three Kingdoms

| Ruler | Rating | Reason shown | Score | Result |
| --- | --- | --- | --- | --- |
| 曹丕 Cao Pi | 1 Smooth | Many cities and deep reserves | 3.21 | 3.5 |
| 孙权 Sun Quan | 1 Smooth | Able officers for war and state | 2.67 | 1.9 |
| 刘备 Liu Bei | 2 Favoured | Able officers for war and state | 1.91 | 3.0 |
| 高定 Gao Ding | 4 Hard | One lone city, with mighty Liu Bei next door | -1.08 | -0.3 |
| 治元多 Zhi Yuanduo | 5 Desperate | Only one city. Only 2 officers to call on | -4.31 | 0.2 |

### 257 The Last Years

| Ruler | Rating | Reason shown | Score | Result |
| --- | --- | --- | --- | --- |
| 司马昭 Sima Zhao | 1 Smooth | Many cities and deep reserves | 3.13 | 3.2 |
| 孙亮 Sun Liang | 2 Favoured | Many cities and deep reserves | 2.41 | 2.0 |
| 刘禅 Liu Shan | 2 Favoured | Many cities and deep reserves | 1.92 | 3.3 |
| 诸葛诞 Zhuge Dan | 4 Hard | One lone city, with mighty Sima Zhao next door | -1.33 | 1.0 |

### World map

| Ruler | Rating | Reason shown | Score | Result |
| --- | --- | --- | --- | --- |
| 康茂德 Commodus | 1 Smooth | Many cities and deep reserves | 3.89 | 3.6 |
| 胡维色迦 Huvishka | 2 Favoured | Few officers, but good ones | 1.94 | 3.1 |
| 混盘况 Hun Panhuang | 2 Favoured | Free cities all round, ready to be taken | 1.28 | 2.0 |
| 董卓 Dong Zhuo | 2 Favoured | Able officers for war and state | 1.05 | 2.5 |
| 刘表 Liu Biao | 2 Favoured | Few officers, but good ones | 0.99 | 2.2 |
| 刘焉 Liu Yan | 2 Favoured | Few officers, but good ones | 0.94 | 1.9 |
| 阿罗多 Aluoduo | 2 Favoured | Stronger armies than any neighbour | 0.87 | 1.0 |
| 孙坚 Sun Jian | 2 Favoured | Few officers, but good ones | 0.83 | 3.2 |
| 童格罗伽 Tomgraka | 3 Even | Only one city. Few officers fit to command alone | 0.79 | 2.5 |
| 故国川王 Gogukcheon | 3 Even | The officers' loyalty is shaky | 0.71 | 2.8 |
| 耶斯博赫 Aritenyesbokhe | 3 Even | Poorer than the neighbours; delay hurts | 0.71 | 2.5 |
| 卑弥呼 Himiko | 3 Even | The neighbour Kuna fields stronger armies | 0.63 | 2.0 |
| 戈契赫尔 Gochihr | 3 Even | The officers' loyalty is shaky | 0.48 | 2.2 |
| 马腾 Ma Teng | 3 Even | The neighbour Dong Zhuo fields stronger armies | 0.47 | 2.3 |
| 孟获 Meng Huo | 3 Even | Poorer than the neighbours; delay hurts | 0.46 | 2.6 |
| 陶谦 Tao Qian | 3 Even | Enemies on every side: 7 houses at the border | 0.43 | 1.3 |
| 刘繇 Liu Yao | 3 Even | Few officers fit to command alone | 0.41 | 1.7 |
| 加达拉特 Gadarat | 3 Even | Enemies on every side: 3 houses at the border | 0.40 | 2.4 |
| 袁绍 Yuan Shao | 3 Even | Only one city. The officers' loyalty is shaky | 0.36 | 1.1 |
| 沃洛吉斯 Vologases IV | 3 Even | Enemies on every side: 7 houses at the border | 0.27 | 2.9 |
| 士燮 Shi Xie | 3 Even | Few officers fit to command alone | 0.10 | 2.3 |
| 和得 Hede | 3 Even | Only one city. Few officers fit to command alone | 0.05 | 0.3 |
| 迦梨迦罗 Karikala | 3 Even | Enemies on every side: 5 houses at the border | -0.11 | 1.1 |
| 鲁德拉辛哈 Rudrasimha I | 3 Even | Enemies on every side: 5 houses at the border | -0.12 | 2.0 |
| 曹操 Cao Cao | 3 Even | Only one city. Enemies on every side: 5 houses at the border | -0.13 | 1.8 |
| 诘汾 Tuoba Jiefen | 3 Even | Only one city. The officers' loyalty is shaky | -0.37 | 1.5 |
| 区连 Qu Lian | 3 Even | Only one city. Poorer than the neighbours; delay hurts | -0.39 | -0.1 |
| 丘力居 Qiuliju | 3 Even | Enemies on every side: 4 houses at the border | -0.40 | 0.1 |
| 袁术 Yuan Shu | 4 Hard | The neighbour Dong Zhuo fields stronger armies | -0.48 | 0.6 |
| 拉比阿 Rabiat | 4 Hard | Only one city. Few officers fit to command alone | -0.51 | 0.1 |
| 耶若室利 Yajna Sri Satakarni | 4 Hard | Few officers fit to command alone | -0.54 | 2.6 |
| 首露王 Suro | 4 Hard | Only one city. Few officers fit to command alone | -0.57 | 0.6 |
| 菲利默 Filimer | 4 Hard | Only one city. Enemies on every side: 4 houses at the border | -0.70 | 1.9 |
| 室利那伽 Siri Naga I | 4 Hard | Only one city. Few officers fit to command alone | -0.74 | 1.6 |
| 朱符 Zhu Fu | 4 Hard | Few officers fit to command alone | -0.78 | -0.2 |
| 卑弥弓呼 Himikuko | 4 Hard | Only one city. Poorer than the neighbours; delay hurts | -0.79 | 0.4 |
| 伐休 Beolhyu | 4 Hard | Only one city. Enemies on every side: 5 houses at the border | -0.81 | 1.1 |
| 安国 Anguo | 4 Hard | Only one city. Few officers fit to command alone | -0.85 | 1.5 |
| 巴洛马尔 Ballomar | 4 Hard | The neighbour Rome fields stronger armies | -0.85 | 2.6 |
| 公孙度 Gongsun Du | 4 Hard | The neighbour Goguryeo fields stronger armies | -0.86 | 0.8 |
| 列夫 Rev I | 4 Hard | Only one city. Few officers fit to command alone | -0.93 | 2.3 |
| 阿布加尔 Abgar VIII | 4 Hard | One lone city, with mighty Rome next door | -0.95 | 2.6 |
| 森古图万 Senguttuvan | 4 Hard | Only one city. Poorer than the neighbours; delay hurts | -0.97 | 1.5 |
| 刘备 Liu Bei | 4 Hard | One lone city, with mighty Yuan Shao next door | -1.04 | 0.6 |
| 阿布萨米亚 Abdsamiya | 4 Hard | One lone city, with mighty Rome next door | -1.09 | 2.1 |
| 魁头 Kuitou | 4 Hard | Only one city. The officers' loyalty is shaky | -1.11 | 0.6 |
| 肖古王 Chogo | 4 Hard | Only one city. Few officers fit to command alone | -1.22 | 0.7 |
| 内敦切利扬 Netunceliyan | 4 Hard | One lone city, with mighty Chera next door | -1.25 | 1.4 |
| 素利 Suli | 4 Hard | Only one city. Poorer than the neighbours; delay hurts | -1.28 | -0.1 |
| 公孙瓒 Gongsun Zan | 4 Hard | One lone city, with mighty Yuan Shao next door | -1.35 | 0.3 |
| 阿勒汗 Alhan Nahfan | 4 Hard | Only one city. Few officers fit to command alone | -1.40 | 2.2 |
| 米拉塔赫马 Miratakhma | 4 Hard | Only one city. Few officers fit to command alone | -1.43 | -0.3 |
| 塔兰 Tharan Yuhanim | 4 Hard | Only one city. Few officers fit to command alone | -1.50 | 1.3 |
| 劳斯 Raus | 5 Desperate | Only one city. Few officers fit to command alone | -1.60 | 0.8 |
| 纳尔塞 Narseh | 5 Desperate | Only one city. Few officers fit to command alone | -1.61 | 0.3 |
| 奥罗德斯 Orodes V | 5 Desperate | Only one city. Few officers fit to command alone | -1.67 | 0.5 |
| 张鲁 Zhang Lu | 5 Desperate | One lone city, with mighty Dong Zhuo next door | -1.73 | 0.3 |
| 卡纳尔塔 Canartha | 5 Desperate | Only one city. Few officers fit to command alone | -1.80 | 2.8 |
| 撒罗玛提斯 Sauromates II | 5 Desperate | Only one city. Few officers fit to command alone | -1.85 | 1.8 |
| 伊勒阿兹 Ilaz Yalut | 5 Desperate | Only one city. Few officers fit to command alone | -1.86 | 1.4 |
| 赞提库斯 Zanticus | 5 Desperate | One lone city, with mighty Rome next door | -1.87 | 0.8 |
| 於夫罗 Yufuluo | 5 Desperate | Only one city. Few officers fit to command alone | -1.92 | 1.7 |
| 阿尔特 Art mac Cuinn | 5 Desperate | One lone city, with mighty Rome next door | -1.94 | 2.8 |
| 尉仇台 Wigutae | 5 Desperate | Only one city. Few officers fit to command alone | -2.17 | 0.8 |
| 阿根托科克斯 Argentocoxos | 5 Desperate | Only one city. Few officers fit to command alone | -2.18 | 0.4 |
| 阿坦贝洛斯 Attambelos VIII | 5 Desperate | Only one city. Few officers fit to command alone | -2.51 | 1.4 |
| 孔融 Kong Rong | 5 Desperate | Only one city. Only 3 officers to call on | -2.54 | -0.6 |
| 韩馥 Han Fu | 5 Desperate | Only one city. Few officers fit to command alone | -2.83 | -0.6 |
| 张杨 Zhang Yang | 5 Desperate | Only one city. Only 3 officers to call on | -3.47 | -0.5 |
| 陆康 Lu Kang | 5 Desperate | Only one city. Only 2 officers to call on | -3.75 | -0.2 |

## Fixed numbers in the tests

The new stats and officers moved several numbers the tests had written down. What changed:

- `titles`: officers per best skill in 190 are 98 / 39 / 25 (was 98 / 41 / 23); eligible for the first rank 17 / 15 / 4 (was 20 / 15 / 3).
- `econ`: the reference vectors were recorded again; the shipped formulas and the prototype still agree on every one. The Unity copy reads the same files.
- `tourney`: the world field may have up to 120 entrants (was 110, now 111; the bracket holds 128).
- `duel-bots`: the named opponents “6 war below / above” are now officers who still have that gap.
- `sim`, `items`, `titles`, `tension`, `engage`, `v4-all`: larger samples. With the old 4 to 12 seeds the results moved by more than their tolerance; with 24 to 48 seeds old and new data both pass.
- `battle-ai`: with twice the battles, holding as defender is equal before and after (0.0 and +1.1 points) and the strength effect is 22 before and 18 now (standard error about 5). The two gates now allow −2 points and ask for 15 points.
- `world`: Rome keeps 12 cities at year 5 in 59 of 60 seeds (one has 11). In 120 other seeds the lowest was 15 now and 17 before, the average 28.0 and 29.1.

## The new officers

Officers join their list in order; “Enters” is the year and city.

### Wei, Jin and the north (China) — 139

| Officer | Lived | W / I / P | Enters | Who they were | Source |
| --- | --- | --- | --- | --- | --- |
| 曹丕 Cao Pi | 187–226 | 68 / 80 / 84 | 204 Xuchang | Emperor Wen of Wei | SGZ 2 |
| 曹彰 Cao Zhang | c. 189–223 | 90 / 42 / 34 | 208 Xuchang | Son of Cao Cao, Prince of Rencheng | SGZ 19 |
| 曹植 Cao Zhi | 192–232 | 30 / 78 / 46 | 211 Xuchang | Son of Cao Cao, Prince of Chen | SGZ 19 |
| 曹昂 Cao Ang | c. 177–197 | 72 / 60 / 62 | 194 Chenliu | Eldest son of Cao Cao | SGZ 20 |
| 曹纯 Cao Chun | 170–210 | 84 / 62 / 60 | 194 Chenliu | Brother of Cao Ren, chief of the elite cavalry | SGZ 9 |
| 曹休 Cao Xiu | ?–228 | 82 / 66 / 58 | 196 Xuchang | Grand Marshal of Wei | SGZ 9 |
| 曹真 Cao Zhen | ?–231 | 80 / 76 / 66 | 196 Xuchang | General-in-Chief of Wei | SGZ 9 |
| 曹爽 Cao Shuang | ?–249 | 48 / 36 / 42 | 227 Luoyang | Regent of Wei, son of Cao Zhen | SGZ 9 |
| 曹叡 Cao Rui | c. 205–239 | 56 / 84 / 80 | 221 Luoyang | Emperor Ming of Wei | SGZ 3 |
| 曹髦 Cao Mao | 241–260 | 58 / 70 / 60 | 254 Luoyang | Emperor of Wei | SGZ 4 |
| 夏侯尚 Xiahou Shang | ?–226 | 76 / 74 / 66 | 204 Xuchang | General Who Conquers the South | SGZ 9 |
| 夏侯玄 Xiahou Xuan | 209–254 | 42 / 76 / 74 | 229 Luoyang | Minister and philosopher of Wei | SGZ 9 |
| 夏侯霸 Xiahou Ba | ?–? | 84 / 64 / 52 | 219 Xuchang | Son of Xiahou Yuan who went over to Shu | SGZ 9 |
| 夏侯楙 Xiahou Mao | ?–? | 40 / 38 / 50 | 212 Xuchang | Son of Xiahou Dun, governor at Chang'an | SGZ 9 |
| 卞夫人 Lady Bian | 160–230 | 20 / 72 / 80 | 190 Xuchang | Consort of Cao Cao, later Empress Dowager | SGZ 5 |
| 甄氏 Lady Zhen | 183–221 | 16 / 70 / 68 | 199 Ye | Consort of Cao Pi, mother of Cao Rui | SGZ 5 |
| 郭女王 Guo Nüwang | 184–235 | 14 / 80 / 70 | 213 Xuchang | Empress of Cao Pi | SGZ 5 |
| 伏寿 Fu Shou | ?–214 | 14 / 62 / 64 | 195 Luoyang | Empress of the last Han emperor | HHS 10 |
| 陈群 Chen Qun | ?–237 | 20 / 82 / 92 | 197 Xuchang | Minister of Works of Wei | SGZ 22 |
| 刘晔 Liu Ye | ?–234 | 34 / 92 / 74 | 198 Shouchun | Strategist of Wei, of the Han imperial clan | SGZ 14 |
| 蒋济 Jiang Ji | ?–249 | 36 / 86 / 78 | 208 Shouchun | Grand Commandant of Wei | SGZ 14 |
| 董昭 Dong Zhao | 156–236 | 26 / 84 / 82 | 196 Chenliu | Minister over the Masses of Wei | SGZ 14 |
| 毛玠 Mao Jie | ?–216 | 28 / 80 / 84 | 192 Chenliu | Head of appointments under Cao Cao | SGZ 12 |
| 任峻 Ren Jun | ?–204 | 46 / 72 / 88 | 190 Chenliu | Director of the farming colonies | SGZ 16 |
| 枣祗 Zao Zhi | ?–c. 200 | 40 / 70 / 86 | 190 Chenliu | Founder of the farming colonies | SGZ 16 |
| 韩浩 Han Hao | ?–? | 70 / 64 / 66 | 191 Luoyang | Protector of the Army under Cao Cao | SGZ 9 |
| 史涣 Shi Huan | ?–209 | 74 / 56 / 48 | 192 Xiaopei | Leader of the Army under Cao Cao | SGZ 9 |
| 吕虔 Lü Qian | ?–? | 74 / 62 / 70 | 192 Chenliu | Inspector of Xu Province | SGZ 18 |
| 朱灵 Zhu Ling | ?–? | 80 / 58 / 50 | 193 Pingyuan | General of the Rear of Wei | SGZ 17 |
| 刘延 Liu Yan (Baima) | ?–? | 66 / 52 / 62 | 197 Puyang | Governor of Dong Commandery | SGZ 1 |
| 刘馥 Liu Fu | ?–208 | 40 / 78 / 92 | 200 Shouchun | Inspector of Yang Province | SGZ 15 |
| 温恢 Wen Hui | 178–223 | 50 / 76 / 80 | 205 Jinyang | Inspector of Yang Province | SGZ 15 |
| 梁习 Liang Xi | ?–230 | 58 / 72 / 90 | 206 Jinyang | Inspector of Bing Province | SGZ 15 |
| 张既 Zhang Ji (Derong) | ?–223 | 60 / 84 / 88 | 203 Chang'an | Inspector of Liang Province | SGZ 15 |
| 贾逵 Jia Kui | 174–228 | 66 / 82 / 86 | 202 Jinyang | Inspector of Yu Province | SGZ 15 |
| 杜畿 Du Ji | 163–224 | 52 / 80 / 92 | 205 Chang'an | Governor of Hedong | SGZ 16 |
| 郑浑 Zheng Hun | ?–? | 38 / 72 / 90 | 198 Yuzhang | Court Architect of Wei | SGZ 16 |
| 赵俨 Zhao Yan | 171–245 | 52 / 80 / 84 | 197 Xuchang | Minister of Works of Wei | SGZ 23 |
| 裴潜 Pei Qian | ?–244 | 56 / 78 / 84 | 208 Xiangyang | Director of the Secretariat | SGZ 23 |
| 杜袭 Du Xi | ?–? | 56 / 76 / 78 | 196 Xiangyang | Counsellor of Wei | SGZ 23 |
| 李通 Li Tong | 168–209 | 82 / 60 / 64 | 192 Runan | Governor of Runan | SGZ 18 |
| 严象 Yan Xiang (Wenze) | 163–200 | 48 / 66 / 68 | 197 Chang'an | Inspector of Yang Province | SGZ 10 |
| 田畴 Tian Chou | 169–214 | 66 / 80 / 78 | 196 Beiping | Recluse of Youbeiping | SGZ 11 |
| 鲜于辅 Xianyu Fu | ?–? | 74 / 60 / 62 | 193 Beiping | General of the Tiger's Teeth | SGZ 8 |
| 崔琰 Cui Yan | c. 163–216 | 46 / 76 / 84 | 195 Nanpi | Senior official under Cao Cao | SGZ 12 |
| 王粲 Wang Can | 177–217 | 18 / 80 / 76 | 194 Xiangyang | One of the Seven Masters of Jian'an | SGZ 21 |
| 陈琳 Chen Lin | ?–217 | 16 / 78 / 66 | 190 Guangling | One of the Seven Masters of Jian'an | SGZ 21 |
| 阮瑀 Ruan Yu | ?–212 | 16 / 76 / 68 | 196 Chenliu | One of the Seven Masters of Jian'an | SGZ 21 |
| 刘桢 Liu Zhen | ?–217 | 18 / 70 / 54 | 200 Beihai | One of the Seven Masters of Jian'an | SGZ 21 |
| 杨修 Yang Xiu | 175–219 | 18 / 86 / 66 | 200 Luoyang | Registrar to Cao Cao | SGZ 19 |
| 祢衡 Mi Heng | 173–198 | 14 / 80 / 34 | 196 Pingyuan | Scholar of Pingyuan | HHS 80 |
| 桓阶 Huan Jie | ?–221 | 30 / 84 / 82 | 194 Changsha | Director of the Secretariat of Wei | SGZ 22 |
| 郭淮 Guo Huai | ?–255 | 84 / 86 / 78 | 219 Jinyang | General of Chariots and Cavalry of Wei | SGZ 26 |
| 郝昭 Hao Zhao | ?–? | 82 / 82 / 64 | 216 Jinyang | Defender of Chencang | SGZ 3 |
| 王双 Wang Shuang | ?–228 | 86 / 32 / 24 | 221 Tianshui | General of Wei | SGZ 35 |
| 费曜 Fei Yao | ?–? | 76 / 50 / 42 | 219 Chang'an | General of the Rear of Wei | SGZ 9 |
| 孙礼 Sun Li | ?–250 | 86 / 64 / 72 | 207 Beiping | Minister of Works of Wei | SGZ 24 |
| 田豫 Tian Yu | 171–252 | 80 / 86 / 76 | 194 Beiping | Colonel Protecting the Wuhuan | SGZ 26 |
| 牵招 Qian Zhao | ?–? | 78 / 78 / 76 | 195 Pingyuan | Governor of Yanmen | SGZ 26 |
| 苏则 Su Ze | ?–223 | 64 / 76 / 84 | 207 Chang'an | Governor of Jincheng | SGZ 16 |
| 辛毗 Xin Pi | ?–? | 28 / 84 / 80 | 200 Xuchang | Commandant of the Guards of Wei | SGZ 25 |
| 高堂隆 Gaotang Long | ?–237 | 18 / 82 / 84 | 213 Beihai | Minister and astronomer of Wei | SGZ 25 |
| 高柔 Gao Rou | 174–263 | 28 / 76 / 88 | 205 Chenliu | Grand Commandant of Wei | SGZ 24 |
| 司马朗 Sima Lang | 171–217 | 30 / 76 / 86 | 196 Luoyang | Inspector of Yan Province, brother of Sima Yi | SGZ 15 |
| 孙资 Sun Zi | ?–251 | 20 / 82 / 78 | 208 Jinyang | Prefect of the Palace Writers | SGZ 14 |
| 马钧 Ma Jun | ?–? | 14 / 90 / 60 | 227 Chang'an | Engineer of Wei | SGZ 29 |
| 张机 Zhang Zhongjing | c. 150–c. 219 | 10 / 88 / 64 | 190 Wan | Physician of Nanyang, styled Zhongjing | 伤寒论自序 |
| 王叔和 Wang Shuhe | ?–? | 10 / 82 / 60 | 225 Luoyang | Imperial Physician | 甲乙经序 |
| 管辂 Guan Lu | 210–256 | 10 / 88 / 50 | 230 Pingyuan | Diviner of Pingyuan | SGZ 29 |
| 杜夔 Du Kui | ?–? | 12 / 72 / 64 | 196 Luoyang | Director of Music | SGZ 29 |
| 刘劭 Liu Shao | ?–? | 16 / 80 / 80 | 213 Nanpi | Scholar-official of Wei | SGZ 21 |
| 杨阜 Yang Fu | ?–? | 64 / 80 / 80 | 205 Tianshui | Colonel of the City Gates | SGZ 25 |
| 赵昂 Zhao Ang | ?–? | 66 / 68 / 62 | 205 Tianshui | Husband of Wang Yi, official of Tianshui | SGZ 25 |
| 王异 Wang Yi | ?–? | 66 / 84 / 62 | 205 Tianshui | Wife of Zhao Ang, defender of Jicheng | SGZ 25 |
| 庞淯 Pang Yu | ?–? | 56 / 64 / 66 | 210 Wuwei | Governor of Xihai, son of Pang Eqin | SGZ 18 |
| 庞娥亲 Pang Eqin | ?–? | 78 / 52 / 40 | 190 Wuwei | Woman of Jiuquan who avenged her father | SGZ 18 |
| 姜叙 Jiang Xu | ?–? | 68 / 62 / 58 | 205 Tianshui | General Who Pacifies the Barbarians | SGZ 25 |
| 韦康 Wei Kang | ?–213 | 40 / 62 / 70 | 208 Tianshui | Inspector of Liang Province | SGZ 10 |
| 王凌 Wang Ling | 172–251 | 72 / 76 / 76 | 208 Jinyang | Grand Commandant of Wei | SGZ 28 |
| 毌丘俭 Guanqiu Jian | ?–255 | 78 / 82 / 68 | 233 Luoyang | General Who Guards the East | SGZ 28 |
| 诸葛诞 Zhuge Dan | ?–258 | 74 / 74 / 72 | 230 Shouchun | Grand General Who Conquers the East | SGZ 28 |
| 文钦 Wen Qin | ?–258 | 86 / 46 / 34 | 228 Xiaopei | Inspector of Yang Province who fled to Wu | SGZ 28 |
| 文鸯 Wen Yang | 238–291 | 93 / 54 / 36 | 254 Xiaopei | Son of Wen Qin, also named Wen Chu | SGZ 28 |
| 令狐愚 Linghu Yu | ?–249 | 56 / 68 / 60 | 227 Jinyang | Inspector of Yan Province, nephew of Wang Ling | SGZ 28 |
| 司马师 Sima Shi | 208–255 | 72 / 90 / 82 | 228 Luoyang | Eldest son of Sima Yi, regent of Wei | JS 2 |
| 司马昭 Sima Zhao | 211–265 | 60 / 90 / 88 | 231 Luoyang | Regent of Wei, King of Jin | JS 2 |
| 司马孚 Sima Fu | 180–272 | 48 / 80 / 86 | 205 Luoyang | Grand Tutor of Wei, brother of Sima Yi | JS 37 |
| 司马望 Sima Wang | 205–271 | 68 / 78 / 72 | 230 Luoyang | Son of Sima Fu, commander in Yongliang | JS 37 |
| 司马伷 Sima Zhou | 227–283 | 70 / 72 / 76 | 247 Luoyang | Prince of Langya, son of Sima Yi | JS 38 |
| 司马炎 Sima Yan | 236–290 | 52 / 72 / 80 | 255 Luoyang | Emperor Wu of Jin | JS 3 |
| 张春华 Zhang Chunhua | 189–247 | 40 / 80 / 66 | 208 Luoyang | Wife of Sima Yi, mother of Shi and Zhao | JS 31 |
| 王元姬 Wang Yuanji | 217–268 | 16 / 80 / 74 | 235 Luoyang | Wife of Sima Zhao, granddaughter of Wang Lang | JS 31 |
| 辛宪英 Xin Xianying | 191–269 | 14 / 88 / 72 | 211 Luoyang | Daughter of Xin Pi | JS 96 |
| 陈泰 Chen Tai | ?–260 | 80 / 88 / 80 | 233 Xuchang | Son of Chen Qun, commander in the west | SGZ 22 |
| 王昶 Wang Chang | ?–259 | 70 / 80 / 80 | 220 Jinyang | Minister of Works of Wei | SGZ 27 |
| 王基 Wang Ji | 190–261 | 74 / 88 / 80 | 225 Beihai | General Who Conquers the South | SGZ 27 |
| 胡质 Hu Zhi | ?–250 | 62 / 74 / 84 | 208 Shouchun | Inspector of Jing Province | SGZ 27 |
| 徐邈 Xu Miao | 171–249 | 46 / 74 / 88 | 205 Beiping | Inspector of Liang Province | SGZ 27 |
| 州泰 Zhou Tai (Wei) | ?–261 | 74 / 76 / 70 | 227 Wan | General Who Conquers the Caitiffs | SGZ 28 |
| 石苞 Shi Bao | ?–273 | 76 / 76 / 78 | 240 Nanpi | Grand Marshal of Jin | JS 33 |
| 陈骞 Chen Qian | ?–? | 74 / 80 / 76 | 235 Guangling | Grand Marshal of Jin | JS 35 |
| 胡奋 Hu Fen | ?–288 | 78 / 60 / 60 | 238 Tianshui | Senior general of Jin | JS 57 |
| 胡烈 Hu Lie | ?–270 | 80 / 54 / 50 | 246 Tianshui | Inspector of Qin Province | SGZ 28 |
| 王濬 Wang Jun | 206–286 | 78 / 82 / 80 | 240 Luoyang | General of the Prancing Dragon | JS 42 |
| 王浑 Wang Hun | 223–297 | 72 / 68 / 72 | 243 Jinyang | Minister of Jin, son of Wang Chang | JS 42 |
| 羊祜 Yang Hu | 221–278 | 68 / 90 / 92 | 244 Chenliu | Grand General Who Conquers the South | JS 34 |
| 杜预 Du Yu | 222–285 | 40 / 94 / 90 | 248 Chang'an | Grandson of Du Ji, conqueror of Jiangling | JS 34 |
| 贾充 Jia Chong | 217–282 | 38 / 76 / 80 | 240 Luoyang | Son of Jia Kui, minister of Jin | JS 40 |
| 裴秀 Pei Xiu | 224–271 | 22 / 86 / 84 | 243 Jinyang | Minister of Jin and cartographer | JS 35 |
| 荀勖 Xun Xu | ?–289 | 18 / 80 / 78 | 240 Xuchang | Director of the Palace Writers of Jin | JS 39 |
| 卫瓘 Wei Guan | 220–291 | 54 / 86 / 82 | 241 Luoyang | Minister of Works of Jin | JS 36 |
| 张华 Zhang Hua | 232–300 | 22 / 88 / 88 | 255 Beiping | Minister of Jin, author of Bowuzhi | JS 36 |
| 马隆 Ma Long | ?–? | 80 / 80 / 62 | 252 Pingyuan | Governor of Xiping under Jin | JS 57 |
| 师纂 Shi Zuan | ?–264 | 74 / 40 / 34 | 254 Chang'an | Officer of Deng Ai | SGZ 28 |
| 庞会 Pang Hui | ?–? | 78 / 46 / 42 | 225 Wuwei | Son of Pang De, general of Wei | SGZ 18 |
| 牵弘 Qian Hong | ?–271 | 74 / 52 / 50 | 248 Pingyuan | Son of Qian Zhao, governor of Longxi | SGZ 26 |
| 钟会 Zhong Hui | 225–264 | 58 / 94 / 84 | 244 Xuchang | Son of Zhong Yao, conqueror of Shu | SGZ 28 |
| 钟毓 Zhong Yu | ?–263 | 26 / 76 / 78 | 230 Xuchang | Elder brother of Zhong Hui | SGZ 13 |
| 傅嘏 Fu Gu | 209–255 | 28 / 86 / 82 | 229 Chang'an | Vice Director of the Secretariat | SGZ 21 |
| 卢毓 Lu Yu | 183–257 | 20 / 74 / 86 | 210 Beiping | Son of Lu Zhi, Minister of Works | SGZ 22 |
| 何晏 He Yan | ?–249 | 14 / 76 / 48 | 216 Luoyang | Minister and philosopher of Wei | SGZ 9 |
| 桓范 Huan Fan | ?–249 | 28 / 86 / 70 | 210 Xiaopei | Minister of Finance, the Bag of Wisdom | SGZ 9 |
| 阮籍 Ruan Ji | 210–263 | 26 / 80 / 40 | 230 Chenliu | One of the Seven Sages of the Bamboo Grove | JS 49 |
| 嵇康 Ji Kang | 223–262 | 38 / 82 / 42 | 243 Xiaopei | One of the Seven Sages of the Bamboo Grove | JS 49 |
| 山涛 Shan Tao | 205–283 | 26 / 76 / 88 | 244 Luoyang | One of the Seven Sages, minister of Jin | JS 43 |
| 刘徽 Liu Hui | ?–? | 8 / 92 / 56 | 255 Beihai | Mathematician | JS 16 |
| 皇甫谧 Huangfu Mi | 215–282 | 10 / 82 / 52 | 240 Tianshui | Scholar and physician of Anding | JS 51 |
| 诸葛绪 Zhuge Xu | ?–? | 64 / 54 / 56 | 250 Beihai | Inspector of Yong Province | SGZ 28 |
| 王颀 Wang Qi | ?–? | 72 / 62 / 64 | 240 Beihai | Governor of Xuantu and Daifang | SGZ 28 |
| 张政 Zhang Zheng | ?–? | 44 / 68 / 70 | 240 Beihai | Border officer of Daifang | SGZ 30 |
| 许仪 Xu Yi | ?–263 | 74 / 34 / 34 | 232 Xiaopei | Son of Xu Chu, officer of Wei | SGZ 28 |
| 张虎 Zhang Hu | ?–? | 76 / 44 / 40 | 222 Jinyang | Son of Zhang Liao, general of Wei | SGZ 17 |
| 乐綝 Yue Chen | ?–257 | 78 / 42 / 46 | 222 Puyang | Son of Yue Jin, Inspector of Yang Province | SGZ 17 |
| 司马骏 Sima Jun | 232–286 | 72 / 76 / 80 | 250 Luoyang | Prince of Fufeng, son of Sima Yi | JS 38 |
| 唐彬 Tang Bin | 235–294 | 76 / 74 / 72 | 256 Pingyuan | General of the Right of Jin | JS 42 |
| 王祥 Wang Xiang | c. 185–268 | 28 / 70 / 84 | 225 Xiapi | Grand Protector of Jin, famed for filial duty | JS 33 |
| 蒋班 Jiang Ban | ?–? | 66 / 66 / 54 | 250 Shouchun | Officer of Zhuge Dan | SGZ 28 |
| 袁涣 Yuan Huan | ?–? | 26 / 76 / 84 | 194 Xiapi | Chamberlain of Wei | SGZ 11 |
| 牛金 Niu Jin | ?–? | 78 / 40 / 36 | 205 Wan | Officer of Cao Ren, General of the Rear | SGZ 9 |

### Shu and the west (China) — 62

| Officer | Lived | W / I / P | Enters | Who they were | Source |
| --- | --- | --- | --- | --- | --- |
| 刘禅 Liu Shan | 207–271 | 14 / 36 / 42 | 223 Chengdu | Second ruler of Shu Han | SGZ 33 |
| 刘封 Liu Feng | ?–220 | 80 / 48 / 40 | 207 Jiangling | Adopted son of Liu Bei | SGZ 40 |
| 刘谌 Liu Chen | ?–263 | 52 / 56 / 60 | 250 Chengdu | Prince of Beidi | SGZ 33 |
| 诸葛瞻 Zhuge Zhan | 227–263 | 56 / 68 / 74 | 245 Chengdu | Son of Zhuge Liang, General of the Guards | SGZ 35 |
| 诸葛尚 Zhuge Shang | ?–263 | 74 / 50 / 46 | 260 Chengdu | Eldest son of Zhuge Zhan | SGZ 35 |
| 诸葛乔 Zhuge Qiao | 204–228 | 46 / 64 / 66 | 222 Jianye | Adopted son of Zhuge Liang | SGZ 35 |
| 黄夫人 Lady Huang | ?–? | 16 / 86 / 76 | 200 Xiangyang | Wife of Zhuge Liang, daughter of Huang Chengyan | SGZ 35 |
| 伊籍 Yi Ji | ?–? | 26 / 76 / 80 | 200 Xiangyang | General Who Makes Culture Shine | SGZ 38 |
| 陈到 Chen Dao | ?–? | 88 / 62 / 52 | 195 Runan | Commander of Yong'an | SGZ 45 |
| 廖化 Liao Hua | ?–264 | 78 / 62 / 58 | 208 Xiangyang | General of Chariots and Cavalry of the Right | SGZ 45 |
| 向朗 Xiang Lang | ?–247 | 28 / 76 / 80 | 200 Xiangyang | General of the Left of Shu | SGZ 41 |
| 向宠 Xiang Chong | ?–240 | 68 / 72 / 68 | 215 Xiangyang | Leader of the Army of Shu | SGZ 41 |
| 费祎 Fei Yi | ?–253 | 38 / 90 / 92 | 214 Jiangxia | General-in-Chief of Shu | SGZ 44 |
| 董允 Dong Yun | ?–246 | 28 / 82 / 90 | 217 Chengdu | Palace Attendant of Shu | SGZ 39 |
| 董和 Dong He | ?–? | 30 / 76 / 88 | 194 Jianning | Governor of Yizhou Commandery | SGZ 39 |
| 李严 Li Yan | ?–234 | 80 / 80 / 78 | 208 Wan | Joint regent of Shu | SGZ 40 |
| 杨仪 Yang Yi (Weigong) | ?–235 | 34 / 80 / 80 | 208 Xiangyang | Chief clerk of Zhuge Liang | SGZ 40 |
| 邓芝 Deng Zhi | ?–251 | 68 / 82 / 84 | 214 Wan | General of Chariots and Cavalry of Shu | SGZ 45 |
| 张翼 Zhang Yi | ?–264 | 78 / 72 / 68 | 214 Chengdu | General of Chariots and Cavalry of the Left | SGZ 45 |
| 张嶷 Zhang Ni | ?–254 | 82 / 78 / 76 | 215 Jiangzhou | General Who Smashes Bandits | SGZ 43 |
| 马忠 Ma Zhong | ?–249 | 74 / 76 / 80 | 221 Zitong | Commander of the southern regions of Shu | SGZ 43 |
| 李恢 Li Hui | ?–231 | 72 / 80 / 76 | 211 Jianning | Commander of the southern command | SGZ 43 |
| 吕凯 Lü Kai | ?–225 | 58 / 72 / 80 | 214 Yunnan | Governor of Yunnan | SGZ 43 |
| 张裔 Zhang Yi (Junsi) | 166–230 | 34 / 78 / 84 | 194 Chengdu | Chief clerk at Chengdu | SGZ 41 |
| 吴班 Wu Ban | ?–? | 74 / 58 / 54 | 211 Chenliu | General of Agile Cavalry of Shu | SGZ 45 |
| 冯习 Feng Xi | ?–222 | 72 / 48 / 40 | 214 Jiangling | Grand Marshal at Yiling | SGZ 45 |
| 陈式 Chen Shi (Shu) | ?–? | 72 / 44 / 40 | 215 Hanzhong | General of Shu | SGZ 35 |
| 傅肜 Fu Rong | ?–222 | 76 / 46 / 44 | 212 Wan | Rearguard commander at Yiling | SGZ 45 |
| 傅佥 Fu Qian | ?–263 | 82 / 60 / 50 | 242 Chengdu | Son of Fu Rong, defender of the pass | SGZ 44 |
| 关兴 Guan Xing | ?–? | 78 / 70 / 62 | 219 Jiangling | Son of Guan Yu | SGZ 36 |
| 张苞 Zhang Bao | ?–? | 82 / 40 / 34 | 213 Jiangling | Eldest son of Zhang Fei | SGZ 36 |
| 赵统 Zhao Tong | ?–? | 70 / 52 / 52 | 224 Chengdu | Eldest son of Zhao Yun | SGZ 36 |
| 赵广 Zhao Guang | ?–263 | 78 / 50 / 44 | 240 Chengdu | Second son of Zhao Yun | SGZ 36 |
| 句扶 Gou Fu | ?–? | 78 / 58 / 48 | 230 Jiangzhou | General of the Left of Shu | SGZ 43 |
| 宗预 Zong Yu | ?–264 | 56 / 72 / 74 | 213 Wan | General Who Guards the Army | SGZ 45 |
| 秦宓 Qin Mi | ?–226 | 14 / 84 / 72 | 194 Chengdu | Minister of Finance of Shu | SGZ 38 |
| 谯周 Qiao Zhou | ?–270 | 10 / 80 / 76 | 224 Chengdu | Scholar and minister of Shu | SGZ 42 |
| 郤正 Xi Zheng | ?–278 | 14 / 72 / 70 | 240 Chengdu | Prefect of the Library | SGZ 42 |
| 陈震 Chen Zhen | ?–235 | 30 / 70 / 78 | 196 Wan | Director of the Secretariat of Shu | SGZ 39 |
| 陈祗 Chen Zhi | ?–258 | 22 / 74 / 76 | 240 Chengdu | Director of the Secretariat of Shu | SGZ 39 |
| 黄皓 Huang Hao | ?–? | 10 / 54 / 24 | 238 Chengdu | Eunuch of Shu | SGZ 39 |
| 霍弋 Huo Yi | ?–? | 76 / 78 / 78 | 221 Zitong | General Who Pacifies the South | SGZ 41 |
| 罗宪 Luo Xian | c. 218–270 | 74 / 82 / 74 | 240 Jiangzhou | Governor of Badong | SGZ 41 |
| 柳隐 Liu Yin | 190–269 | 74 / 66 / 68 | 224 Chengdu | Commander of the Golden Stockade | HYGZ11 |
| 胡济 Hu Ji | ?–? | 58 / 64 / 72 | 224 Wan | General Who Guards the West | SGZ 39 |
| 蒋斌 Jiang Bin | ?–264 | 66 / 64 / 64 | 245 Chengdu | Son of Jiang Wan, commander at Hancheng | SGZ 44 |
| 蒋舒 Jiang Shu | ?–? | 62 / 40 / 34 | 255 Zitong | Commander of Wuxing | SGZ 44 |
| 董厥 Dong Jue | ?–? | 54 / 72 / 80 | 230 Wan | General Who Assists the State | SGZ 35 |
| 黄崇 Huang Chong | ?–263 | 64 / 74 / 58 | 248 Chengdu | Son of Huang Quan | SGZ 43 |
| 高翔 Gao Xiang | ?–? | 72 / 50 / 46 | 216 Jiangling | General of the Right of Shu | SGZ 43 |
| 王连 Wang Lian | ?–? | 32 / 70 / 88 | 205 Zitong | Colonel of the Salt Monopoly | SGZ 41 |
| 杨洪 Yang Hong (Jixiu) | ?–228 | 36 / 80 / 84 | 211 Jiangzhou | Governor of Shu Commandery | SGZ 41 |
| 彭羕 Peng Yang | 178–214 | 20 / 80 / 50 | 200 Zitong | Headquarters officer of Yi Province | SGZ 40 |
| 费诗 Fei Shi | ?–? | 24 / 72 / 74 | 211 Zitong | Remonstrance official of Shu | SGZ 41 |
| 郭攸之 Guo Youzhi | ?–? | 18 / 70 / 72 | 221 Wan | Palace Attendant of Shu | SGZ 39 |
| 蒲元 Pu Yuan | ?–? | 58 / 72 / 54 | 225 Chengdu | Swordsmith of Shu | 诸葛亮别传 |
| 陈寿 Chen Shou | 233–297 | 10 / 80 / 72 | 253 Chengdu | Author of the Records of the Three Kingdoms | JS 82 |
| 李密 Li Mi | 224–287 | 12 / 74 / 74 | 250 Jiangzhou | Official of Shu, author of a famous memorial | JS 88 |
| 孟琰 Meng Yan | ?–? | 78 / 46 / 44 | 222 Jianning | Commander of the Tiger Infantry | HYGZ4 |
| 爨习 Cuan Xi | ?–? | 60 / 62 / 64 | 208 Jianning | General of Shu from a great clan of the south | HYGZ4 |
| 雍闿 Yong Kai | ?–225 | 66 / 68 / 60 | 214 Jianning | Magnate of Yizhou Commandery | SGZ 43 |
| 朱褒 Zhu Bao | ?–225 | 58 / 48 / 46 | 220 Jianning | Governor of Zangke | SGZ 33 |

### Wu and the southeast (China) — 77

| Officer | Lived | W / I / P | Enters | Who they were | Source |
| --- | --- | --- | --- | --- | --- |
| 孙权 Sun Quan | 182–252 | 70 / 84 / 90 | 196 Wu | First emperor of Wu | SGZ 47 |
| 孙翊 Sun Yi | 184–204 | 82 / 40 / 44 | 201 Wu | Governor of Danyang, brother of Sun Quan | SGZ 51 |
| 孙瑜 Sun Yu | 177–215 | 74 / 72 / 72 | 200 Wu | General, son of Sun Jing | SGZ 51 |
| 孙皎 Sun Jiao | ?–219 | 76 / 68 / 68 | 204 Wu | General, son of Sun Jing | SGZ 51 |
| 孙奂 Sun Huan (Jiming) | 195–234 | 70 / 62 / 70 | 219 Wu | Governor of Jiangxia, son of Sun Jing | SGZ 51 |
| 孙韶 Sun Shao | 188–241 | 80 / 66 / 60 | 205 Wu | General Who Guards the North | SGZ 51 |
| 孙桓 Sun Huan (Shuwu) | 198–223 | 80 / 66 / 58 | 217 Wu | General of the Household | SGZ 51 |
| 孙登 Sun Deng | 209–241 | 40 / 76 / 84 | 227 Jianye | Crown prince of Wu | SGZ 59 |
| 孙和 Sun He | 224–253 | 34 / 66 / 68 | 242 Jianye | Deposed crown prince of Wu | SGZ 59 |
| 孙亮 Sun Liang | 243–260 | 40 / 72 / 50 | 256 Jianye | Second emperor of Wu | SGZ 48 |
| 孙休 Sun Xiu | 235–264 | 44 / 76 / 72 | 253 Jianye | Emperor Jing of Wu | SGZ 48 |
| 孙皓 Sun Hao | 242–284 | 60 / 64 / 34 | 260 Jianye | Last emperor of Wu | SGZ 48 |
| 孙峻 Sun Jun | 219–256 | 68 / 62 / 40 | 240 Jianye | Chancellor of Wu | SGZ 64 |
| 孙綝 Sun Chen | 231–259 | 60 / 56 / 32 | 250 Jianye | Regent of Wu | SGZ 64 |
| 孙静 Sun Jing | ?–? | 66 / 66 / 64 | 190 Wu | Younger brother of Sun Jian | SGZ 51 |
| 孙贲 Sun Ben | ?–? | 72 / 54 / 62 | 190 Yuzhang | Governor of Yuzhang, nephew of Sun Jian | SGZ 51 |
| 吴景 Wu Jing | ?–203 | 72 / 56 / 66 | 190 Wu | Governor of Danyang, brother of Lady Wu | SGZ 50 |
| 吴夫人 Lady Wu | ?–202 | 24 / 82 / 80 | 190 Wu | Wife of Sun Jian, mother of Sun Ce and Sun Quan | SGZ 50 |
| 孙夫人 Lady Sun | ?–? | 76 / 62 / 50 | 207 Jianye | Sister of Sun Quan, wife of Liu Bei | SGZ 37 |
| 大乔 Da Qiao | ?–? | 14 / 66 / 64 | 199 Lujiang | Elder daughter of Lord Qiao, consort of Sun Ce | SGZ 54 |
| 小乔 Xiao Qiao | ?–? | 16 / 70 / 62 | 199 Lujiang | Younger daughter of Lord Qiao, consort of Zhou Yu | SGZ 54 |
| 步练师 Bu Lianshi | ?–238 | 14 / 66 / 70 | 207 Lujiang | Consort of Sun Quan, kinswoman of Bu Zhi | SGZ 50 |
| 孙鲁班 Sun Luban | ?–? | 22 / 70 / 42 | 229 Jianye | Daughter of Sun Quan, Princess Quan | SGZ 50 |
| 徐氏 Lady Xu | ?–? | 40 / 80 / 60 | 200 Jianye | Wife of Sun Yi | SGZ 51 |
| 张纮 Zhang Hong | 153–212 | 22 / 86 / 88 | 194 Guangling | Senior adviser, one of the two Zhangs | SGZ 53 |
| 诸葛瑾 Zhuge Jin | 174–241 | 50 / 80 / 86 | 200 Jianye | Grand General of Wu, brother of Zhuge Liang | SGZ 52 |
| 诸葛恪 Zhuge Ke | 203–253 | 66 / 84 / 64 | 222 Jianye | Regent of Wu, son of Zhuge Jin | SGZ 64 |
| 顾雍 Gu Yong | 168–243 | 20 / 84 / 94 | 195 Wu | Chancellor of Wu | SGZ 52 |
| 顾谭 Gu Tan | c. 205–c. 246 | 22 / 78 / 80 | 228 Wu | Minister of Wu, grandson of Gu Yong | SGZ 52 |
| 阚泽 Kan Ze | ?–243 | 20 / 84 / 80 | 200 Kuaiji | Grand Tutor to the crown prince | SGZ 53 |
| 张温 Zhang Wen | 193–230 | 26 / 76 / 74 | 220 Wu | Tutor to the crown prince of Wu | SGZ 57 |
| 张承 Zhang Cheng | 178–244 | 64 / 70 / 74 | 208 Guangling | Son of Zhang Zhao, commander at Ruxu | SGZ 52 |
| 董袭 Dong Xi | ?–? | 86 / 42 / 38 | 196 Kuaiji | Lieutenant General | SGZ 55 |
| 陈武 Chen Wu | ?–215 | 86 / 46 / 44 | 195 Lujiang | Lieutenant General | SGZ 55 |
| 陈表 Chen Biao | c. 204–c. 237 | 68 / 70 / 68 | 224 Wu | Son of Chen Wu, general of Wu | SGZ 55 |
| 凌操 Ling Cao | ?–203 | 80 / 38 / 36 | 195 Wu | Father of Ling Tong | SGZ 55 |
| 贺齐 He Qi | ?–227 | 86 / 76 / 70 | 196 Kuaiji | General of the Rear of Wu | SGZ 60 |
| 吕范 Lü Fan | ?–228 | 64 / 72 / 82 | 194 Runan | Grand Marshal of Wu | SGZ 56 |
| 全琮 Quan Cong | c. 198–c. 249 | 76 / 74 / 74 | 217 Wu | Grand Marshal of the Right of Wu | SGZ 60 |
| 全怿 Quan Yi | ?–? | 62 / 46 / 48 | 245 Jianye | Son of Quan Cong, general of Wu | SGZ 60 |
| 徐盛 Xu Sheng | ?–? | 86 / 80 / 60 | 200 Wu | General Who Pacifies the East | SGZ 55 |
| 潘璋 Pan Zhang | ?–234 | 84 / 60 / 36 | 200 Puyang | General of the Right of Wu | SGZ 55 |
| 丁奉 Ding Feng | ?–271 | 90 / 72 / 52 | 212 Lujiang | Grand Marshal of Wu | SGZ 55 |
| 朱然 Zhu Ran | 182–249 | 80 / 82 / 66 | 200 Wu | Grand Marshal of the Left of Wu | SGZ 56 |
| 朱桓 Zhu Huan | 177–238 | 86 / 80 / 62 | 202 Wu | General of the Van of Wu | SGZ 56 |
| 朱异 Zhu Yi | ?–257 | 80 / 62 / 50 | 236 Wu | Son of Zhu Huan, general of Wu | SGZ 56 |
| 朱绩 Zhu Ji | ?–270 | 76 / 74 / 66 | 228 Wu | Son of Zhu Ran, also called Shi Ji | SGZ 56 |
| 吕据 Lü Ju | ?–256 | 72 / 58 / 52 | 235 Jianye | Son of Lü Fan, general of Wu | SGZ 56 |
| 骆统 Luo Tong | 193–228 | 60 / 76 / 80 | 212 Kuaiji | Commander at Ruxu | SGZ 57 |
| 朱据 Zhu Ju | c. 194–c. 250 | 70 / 68 / 72 | 221 Wu | General of Agile Cavalry of Wu | SGZ 57 |
| 潘濬 Pan Jun | ?–239 | 64 / 78 / 84 | 208 Wuling | Minister of Ceremonies of Wu | SGZ 61 |
| 钟离牧 Zhongli Mu | ?–? | 72 / 74 / 74 | 240 Kuaiji | General Who Pacifies Wei | SGZ 60 |
| 陆抗 Lu Kang (Youjie) | 226–274 | 78 / 93 / 84 | 245 Wu | Grand Marshal of Wu, son of Lu Xun | SGZ 58 |
| 是仪 Shi Yi (Ziyu) | ?–? | 28 / 72 / 84 | 204 Beihai | Vice Director of the Secretariat of Wu | SGZ 62 |
| 胡综 Hu Zong | 183–243 | 42 / 76 / 72 | 204 Runan | Palace Attendant of Wu | SGZ 62 |
| 留赞 Liu Zan | 183–255 | 80 / 50 / 44 | 212 Kuaiji | General of the Left of Wu | SGZ 64 |
| 唐咨 Tang Zi | ?–? | 68 / 58 / 54 | 225 Guangling | General of the Left of Wu, born in Wei | SGZ 28 |
| 卫温 Wei Wen | ?–231 | 66 / 54 / 56 | 224 Jianye | General and navigator of Wu | SGZ 47 |
| 周鲂 Zhou Fang | ?–? | 66 / 86 / 76 | 224 Wu | Governor of Poyang | SGZ 60 |
| 周处 Zhou Chu | 236–297 | 88 / 70 / 70 | 256 Wu | Son of Zhou Fang, later general of Jin | JS 58 |
| 韦昭 Wei Zhao | 204–273 | 10 / 76 / 78 | 228 Wu | Grand Historian of Wu | SGZ 65 |
| 张悌 Zhang Ti | c. 236–280 | 60 / 76 / 76 | 260 Xiangyang | Last chancellor of Wu | SGZ 48 |
| 步阐 Bu Chan | ?–272 | 68 / 54 / 54 | 247 Jiangling | Commander of Xiling, son of Bu Zhi | SGZ 52 |
| 陶璜 Tao Huang | ?–? | 76 / 80 / 80 | 256 Guiyang | Governor of Jiao Province | JS 57 |
| 赵达 Zhao Da | ?–? | 10 / 84 / 52 | 205 Kuaiji | Mathematician and diviner of Wu | SGZ 63 |
| 葛玄 Ge Xuan | 164–244 | 20 / 76 / 46 | 200 Jianye | Taoist, called Immortal Duke Ge | 抱朴子 |
| 祖郎 Zu Lang | ?–? | 76 / 40 / 34 | 192 Jianye | Clan chief of the Danyang hills | SGZ 46 |
| 费栈 Fei Zhan | ?–? | 66 / 44 / 38 | 212 Jianye | Chief of the Danyang hill people | SGZ 58 |
| 诸葛靓 Zhuge Jing | ?–? | 68 / 66 / 64 | 254 Shouchun | Son of Zhuge Dan, Grand Marshal of Wu | JS 77 |
| 濮阳兴 Puyang Xing | ?–264 | 34 / 64 / 70 | 246 Chenliu | Chancellor of Wu | SGZ 64 |
| 张布 Zhang Bu | ?–264 | 66 / 56 / 50 | 252 Jianye | General of the Left of Wu | SGZ 64 |
| 华覈 Hua He | 219–278 | 14 / 72 / 78 | 246 Wu | Director of the Eastern Library of Wu | SGZ 65 |
| 沈莹 Shen Ying | ?–280 | 76 / 56 / 60 | 256 Kuaiji | Governor of Danyang | SGZ 48 |
| 吾彦 Wu Yan | ?–? | 82 / 70 / 68 | 252 Wu | Governor of Jianping | JS 57 |
| 孙邵 Sun Shao (Changxu) | 163–225 | 40 / 74 / 82 | 196 Beihai | First chancellor of Wu | SGZ 47 |
| 薛莹 Xue Ying | ?–282 | 14 / 76 / 70 | 248 Jianye | Historian of Wu, son of Xue Zong | SGZ 53 |
| 全端 Quan Duan | ?–? | 64 / 48 / 46 | 244 Jianye | Officer of Wu, kinsman of Quan Cong | SGZ 28 |

### Other houses, scholars and peoples (China) — 65

| Officer | Lived | W / I / P | Enters | Who they were | Source |
| --- | --- | --- | --- | --- | --- |
| 陈宫 Chen Gong | ?–199 | 50 / 88 / 78 | 191 Puyang | Strategist of Lü Bu | SGZ 7 |
| 王允 Wang Yun | 137–192 | 34 / 82 / 80 | 190 Luoyang | Minister over the Masses of Han | HHS 66 |
| 蔡邕 Cai Yong | 133–192 | 14 / 82 / 76 | 190 Chenliu | Scholar and general of the household | HHS 60 |
| 皇甫嵩 Huangfu Song | ?–195 | 78 / 86 / 76 | 190 Chang'an | Conqueror of the Yellow Turbans | HHS 71 |
| 朱儁 Zhu Jun | ?–195 | 78 / 76 / 70 | 190 Luoyang | General who crushed the Yellow Turbans | HHS 71 |
| 卢植 Lu Zhi | ?–192 | 68 / 80 / 84 | 190 Beiping | Scholar-general, teacher of Liu Bei | HHS 64 |
| 鲍信 Bao Xin | 152–192 | 76 / 78 / 68 | 190 Beihai | Chancellor of Jibei | SGZ 12 |
| 张邈 Zhang Miao | ?–195 | 48 / 62 / 66 | 190 Chenliu | Governor of Chenliu, famed for his generosity | SGZ 7 |
| 臧洪 Zang Hong | 160–196 | 66 / 68 / 74 | 190 Guangling | Governor of Dong Commandery | HHS 58 |
| 刘虞 Liu Yu | ?–193 | 30 / 66 / 90 | 190 Beiping | Governor of You Province, Han kinsman | HHS 73 |
| 宋宪 Song Xian | ?–? | 72 / 38 / 32 | 194 Puyang | Officer of Lü Bu | SGZ 7 |
| 魏续 Wei Xu | ?–? | 74 / 36 / 30 | 194 Puyang | Officer and kinsman of Lü Bu | SGZ 7 |
| 侯成 Hou Cheng | ?–? | 70 / 40 / 36 | 194 Puyang | Officer of Lü Bu | SGZ 7 |
| 杨奉 Yang Feng | ?–197 | 76 / 44 / 40 | 191 Jinyang | Former White Wave chief, escort of the emperor | HHS 72 |
| 段煨 Duan Wei | ?–209 | 68 / 62 / 72 | 190 Chang'an | General at Huayin | HHS 72 |
| 董承 Dong Cheng | ?–200 | 62 / 58 / 52 | 195 Luoyang | General of Chariots and Cavalry of Han | SGZ 32 |
| 袁谭 Yuan Tan | ?–205 | 68 / 52 / 50 | 193 Pingyuan | Eldest son of Yuan Shao | SGZ 6 |
| 袁熙 Yuan Xi | ?–207 | 58 / 54 / 54 | 196 Nanpi | Second son of Yuan Shao | SGZ 6 |
| 袁尚 Yuan Shang | ?–207 | 72 / 56 / 50 | 198 Ye | Youngest son and heir of Yuan Shao | SGZ 6 |
| 高干 Gao Gan | ?–206 | 68 / 58 / 60 | 196 Jinyang | Nephew of Yuan Shao, governor of Bing | SGZ 6 |
| 淳于琼 Chunyu Qiong | ?–200 | 72 / 42 / 40 | 192 Ye | One of the Eight Colonels, general of Yuan Shao | SGZ 1 |
| 韩猛 Han Meng | ?–? | 78 / 34 / 28 | 195 Nanpi | Officer of Yuan Shao | SGZ 10 |
| 马延 Ma Yan | ?–? | 72 / 42 / 38 | 198 Ye | Officer of Yuan Shang | SGZ 1 |
| 焦触 Jiao Chu | ?–? | 70 / 44 / 46 | 200 Nanpi | Self-declared Inspector of You | SGZ 6 |
| 辛评 Xin Ping | ?–204 | 28 / 74 / 70 | 191 Ye | Adviser of Yuan Shao, brother of Xin Pi | SGZ 6 |
| 刘琦 Liu Qi | ?–209 | 44 / 62 / 64 | 200 Xiangyang | Eldest son of Liu Biao | SGZ 35 |
| 刘琮 Liu Cong | ?–? | 24 / 50 / 54 | 206 Xiangyang | Second son of Liu Biao | SGZ 6 |
| 张羡 Zhang Xian | ?–200 | 60 / 68 / 72 | 190 Changsha | Governor of Changsha | SGZ 6 |
| 韩玄 Han Xuan | ?–? | 46 / 44 / 54 | 201 Changsha | Governor of Changsha | SGZ 32 |
| 刘磐 Liu Pan | ?–? | 80 / 46 / 42 | 198 Changsha | Nephew of Liu Biao | SGZ 49 |
| 苏飞 Su Fei | ?–? | 66 / 60 / 54 | 198 Jiangxia | Area commander under Huang Zu | SGZ 55 |
| 韩嵩 Han Song | ?–? | 18 / 76 / 76 | 192 Xiangyang | Adviser of Liu Biao | SGZ 6 |
| 宋忠 Song Zhong | ?–? | 10 / 74 / 66 | 192 Xiangyang | Scholar of Jing Province | HHS 74 |
| 司马徽 Sima Hui | ?–208 | 14 / 88 / 62 | 195 Xiangyang | Recluse known as Water Mirror | SGZ 35 |
| 庞德公 Pang Degong | ?–? | 18 / 80 / 60 | 192 Xiangyang | Recluse, uncle of Pang Tong | HHS 83 |
| 黄承彦 Huang Chengyan | ?–? | 14 / 76 / 58 | 192 Xiangyang | Father-in-law of Zhuge Liang | SGZ 35 |
| 石韬 Shi Tao | ?–? | 26 / 74 / 78 | 196 Xiangyang | Colonel of the farming colonies of Wei | SGZ 35 |
| 孟建 Meng Jian | ?–? | 42 / 72 / 76 | 196 Runan | Inspector of Liang Province | SGZ 35 |
| 庞羲 Pang Xi | ?–? | 60 / 62 / 66 | 194 Jiangzhou | Governor of Baxi | SGZ 31 |
| 赵韪 Zhao Wei | ?–201 | 72 / 62 / 56 | 190 Yong'an | General of the Household, magnate of Baxi | HYGZ5 |
| 李异 Li Yi | ?–? | 74 / 44 / 34 | 198 Yong'an | Officer of Zhao Wei, later of Wu | SGZ 31 |
| 王累 Wang Lei | ?–211 | 26 / 72 / 68 | 194 Chengdu | Attendant official of Yi Province | SGZ 31 |
| 郑度 Zheng Du | ?–? | 28 / 82 / 68 | 205 Chengdu | Attendant official of Yi Province | SGZ 37 |
| 刘璝 Liu Gui | ?–? | 74 / 50 / 44 | 200 Zitong | Officer of Liu Zhang | SGZ 32 |
| 吴兰 Wu Lan | ?–218 | 74 / 46 / 40 | 206 Zitong | General of Liu Bei | SGZ 32 |
| 费观 Fei Guan | ?–? | 60 / 66 / 70 | 205 Jiangxia | Commander at Jiangzhou | SGZ 45 |
| 刘循 Liu Xun | ?–? | 68 / 54 / 56 | 206 Chengdu | Eldest son of Liu Zhang | SGZ 31 |
| 阎行 Yan Xing | ?–? | 88 / 52 / 50 | 196 Wuwei | Officer of Han Sui, later of Cao Cao | SGZ 15 |
| 杨秋 Yang Qiu | ?–? | 70 / 52 / 50 | 196 Tianshui | One of the generals of Guanzhong, later of Wei | SGZ 1 |
| 梁兴 Liang Xing | ?–212 | 72 / 40 / 34 | 200 Chang'an | One of the generals of Guanzhong | SGZ 17 |
| 程银 Cheng Yin | ?–? | 70 / 44 / 40 | 200 Chang'an | One of the generals of Guanzhong | SGZ 8 |
| 昌豨 Chang Xi | ?–206 | 80 / 44 / 36 | 196 Xiapi | One of the Taishan chiefs | SGZ 17 |
| 孙观 Sun Guan | ?–217 | 76 / 50 / 46 | 195 Xiaopei | Inspector of Qing Province | SGZ 18 |
| 尹礼 Yin Li | ?–222 | 68 / 42 / 44 | 196 Xiapi | Governor of Dongguan | SGZ 18 |
| 管亥 Guan Hai | ?–? | 82 / 28 / 18 | 190 Beihai | Yellow Turban chief of Qing Province | SGZ 49 |
| 左慈 Zuo Ci | ?–? | 12 / 86 / 40 | 195 Lujiang | Magician of Lujiang | HHS 82 |
| 于吉 Yu Ji | ?–200 | 8 / 76 / 48 | 194 Wu | Taoist from Langya | SGZ 46 |
| 胡昭 Hu Zhao | 161–250 | 12 / 78 / 60 | 196 Luoyang | Recluse and calligrapher | SGZ 11 |
| 治元多 Zhi Yuanduo | ?–? | 78 / 44 / 42 | 218 Wuwei | Chief of the Lushui Hu | SGZ 15 |
| 伊健妓妾 Yijian Jiqie | ?–? | 76 / 38 / 34 | 219 Wuwei | Chief of the Lushui Hu | SGZ 15 |
| 杨千万 Yang Qianwan | ?–? | 76 / 42 / 46 | 206 Tianshui | King of the Di at Xingguo | SGZ 30 |
| 迷当 Midang | ?–? | 78 / 44 / 42 | 244 Tianshui | King of the Qiang | SGZ 26 |
| 治无戴 Zhi Wudai | ?–? | 76 / 42 / 40 | 244 Wuwei | Chief of the Hu of Liang | SGZ 26 |
| 秃发树机能 Tufa Shujineng | ?–279 | 88 / 70 / 48 | 256 Wuwei | Xianbei chief of the Gansu corridor | JS 126 |
| 鲁昔 Lu Xi | ?–216 | 82 / 36 / 28 | 206 Jinyang | Wuhuan chief of Bing Province | SGZ 15 |

### Rest of the world — 86

Nine of them stand on the world map from the start; the others enter in their year.

#### Roman — 28

| Officer | Lived | W / I / P | Enters | Who they were | Source |
| --- | --- | --- | --- | --- | --- |
| 埃拉加巴 Elagabalus | 204–222 | 24 / 42 / 20 | 218 Emesa | Emperor and priest of Emesa | Herodian 5; Dio 80 |
| 塞·亚历山 Severus Alexander | 208–235 | 40 / 64 / 70 | 222 Rome | Roman emperor | Herodian 6 |
| 戈尔迪三世 Gordian III | 225–244 | 44 / 56 / 54 | 238 Rome | Roman emperor | Historia Augusta, Gordian |
| 加里恩努斯 Gallienus | 218–268 | 76 / 80 / 72 | 240 Mediolanum | Roman emperor | Zosimus 1 |
| 加卢斯 Trebonianus Gallus | 206–253 | 58 / 56 / 60 | 236 Novae | Governor of Moesia, then emperor | Zosimus 1.24 |
| 埃米利安 Aemilian | c. 210–253 | 72 / 52 / 48 | 238 Sirmium | Governor of Moesia, then emperor | Zosimus 1.28 |
| 波斯图穆斯 Postumus | ?–269 | 80 / 78 / 76 | 250 Colonia Agrippina | Emperor in Gaul | Eutropius 9.9 |
| 克劳狄二世 Claudius Gothicus | 214–270 | 86 / 72 / 64 | 242 Sirmium | Emperor, victor over the Goths | Zosimus 1.42 |
| 奥勒良 Aurelian | 214–275 | 90 / 84 / 74 | 241 Sirmium | Emperor, Restorer of the World | Historia Augusta, Aurelian |
| 普罗布斯 Probus | 232–282 | 84 / 76 / 76 | 253 Sirmium | Roman emperor | Historia Augusta, Probus |
| 戴克里先 Diocletian | c. 244–c. 312 | 70 / 88 / 92 | 268 Sirmium | Roman emperor | Eutropius 9 |
| 奥雷奥卢斯 Aureolus | ?–268 | 80 / 62 / 46 | 252 Mediolanum | Commander of the cavalry | Zosimus 1.40 |
| 德克西普斯 Dexippus | c. 210–c. 273 | 64 / 80 / 72 | 235 Athens | Historian and defender of Athens | Dexippus, Scythica |
| 朗基努斯 Longinus | c. 213–273 | 10 / 86 / 70 | 240 Athens | Philosopher and counsellor of Zenobia | Historia Augusta, Aurelian 30 |
| 波菲利 Porphyry | c. 234–c. 305 | 10 / 86 / 56 | 262 Damascus | Philosopher of Tyre | Porphyry, Life of Plotinus |
| 丢番图 Diophantus | ?–? | 8 / 92 / 50 | 240 Alexandria | Mathematician of Alexandria | Arithmetica |
| 格列高利 Gregory the Wonderworker | c. 213–c. 270 | 14 / 78 / 76 | 240 Trapezus | Bishop in Pontus | Gregory of Nyssa, Life |
| 狄奥尼修斯 Dionysius of Alexandria | c. 190–264 | 14 / 78 / 74 | 215 Alexandria | Bishop of Alexandria | Eusebius HE 7 |
| 加尔吉利 Gargilius Martialis | ?–260 | 74 / 72 / 68 | 232 Iol | Cavalry commander and writer on gardens | CIL VIII 9047 |
| 维克托里努 Victorinus | ?–271 | 76 / 66 / 56 | 258 Colonia Agrippina | Emperor in Gaul | Eutropius 9.9 |
| 维多利亚 Victoria | ?–? | 20 / 78 / 76 | 258 Colonia Agrippina | Mother of Victorinus | Aurelius Victor 33 |
| 泰特里库斯 Tetricus | ?–? | 46 / 62 / 68 | 258 Burdigala | Governor of Aquitania, last Gallic emperor | Eutropius 9.13 |
| 苏克西安 Successianus | ?–? | 80 / 72 / 60 | 246 Trapezus | Defender of Pityus, later Prefect | Zosimus 1.32 |
| 塞尼乌斯 Sennius Sollemnis | ?–? | 34 / 66 / 74 | 212 Lutetia | Notable of the Viducasses, federal priest | CIL XIII 3162 |
| 萨洛尼娜 Salonina | ?–268 | 16 / 74 / 68 | 246 Mediolanum | Empress, wife of Gallienus | Porphyry, Life of Plotinus 12 |
| 波鲁克斯 Julius Pollux | ?–? | 12 / 74 / 62 | 190 Athens | Professor of rhetoric at Athens | Philostratus, Lives 2.12 |
| 尤·特伦提 Julius Terentius | ?–239 | 76 / 56 / 52 | 228 Dura-Europos | Tribune of the Twentieth Palmyrene Cohort | Dura temple painting; epitaph, HTR 1941 |
| 卡利斯提尼 Kallisthenes of Olbia | ?–? | 44 / 68 / 74 | 200 Olbia | Eponymous archon of Olbia | IOSPE I2 42 |

#### Arab — 9

| Officer | Lived | W / I / P | Enters | Who they were | Source |
| --- | --- | --- | --- | --- | --- |
| 卡利尼库斯 Callinicus | ?–? | 14 / 72 / 60 | 255 Petra | Sophist of Petra | Suda |
| 莫基摩斯 Mokimos | ?–? | 72 / 50 / 46 | 208 Berenice | Palmyrene soldier at Berenike | SEG 48.1977 |
| 巴拉特斯 Barates | ?–? | 54 / 60 / 58 | 190 Eboracum | Man of Palmyra living in Britain | RIB 1065 |
| 奥登纳图斯 Odaenathus | c. 220–267 | 86 / 80 / 76 | 242 Palmyra | Lord of Palmyra | Zosimus 1.39 |
| 芝诺比娅 Zenobia | c. 240–? | 70 / 86 / 82 | 258 Palmyra | Queen of Palmyra | Zosimus 1.44 |
| 扎布达斯 Zabdas | ?–? | 84 / 68 / 50 | 256 Palmyra | General of Palmyra | Zosimus 1.44 |
| 扎拜 Zabbai | ?–? | 78 / 56 / 48 | 258 Palmyra | General of Palmyra | CIS II 3947 |
| 沃罗德 Worod | ?–? | 56 / 76 / 78 | 252 Palmyra | Viceroy of Palmyra | CIS II 3940 |
| 哈杜丹 Haddudan | ?–? | 42 / 66 / 64 | 258 Palmyra | Senator of Palmyra and priest of Bel | Palmyrene inscriptions 272-273 |

#### Celt — 7

| Officer | Lived | W / I / P | Enters | Who they were | Source |
| --- | --- | --- | --- | --- | --- |
| 蕾吉娜 Regina | ?–? | 20 / 60 / 62 | 190 Eboracum | Woman of the Catuvellauni | RIB 1065 |
| 洛西奥 Lossio Veda | ?–? | 72 / 54 / 52 | 214 Caledonia | Caledonian, grandson of Vepogenus | RIB 191 |
| 凯布雷 Cairbre Lifechair | ?–c. 284 | 78 / 68 / 70 | 240 Tara | High king, son of Cormac | Annals of the Four Masters |
| 弗格斯 Fergus Dubdétach | ?–c. 226 | 76 / 48 / 50 | 205 Tara | King of Ulster | Annals of the Four Masters |
| 菲亚哈 Fiacha Muillethan | ?–? | 74 / 60 / 62 | 215 Tara | King of Munster, son of Éogan | Book of Leinster |
| 奥斯卡 Oscar | ?–? | 92 / 42 / 34 | 236 Tara | Warrior of the Fianna, son of Oisín | Fenian Cycle |
| 卡伊尔特 Caílte | ?–? | 82 / 66 / 56 | 212 Tara | Warrior of the Fianna | Acallam na Senórach |

#### Persia — 5

| Officer | Lived | W / I / P | Enters | Who they were | Source |
| --- | --- | --- | --- | --- | --- |
| 沙普尔一世 Shapur I | c. 215–270 | 84 / 82 / 82 | 232 Istakhr | King of Kings of Persia | ŠKZ inscription |
| 摩尼 Mani | 216–c. 276 | 14 / 84 / 70 | 240 Ctesiphon | Founder of Manichaeism | Cologne Mani Codex |
| 巴赫拉姆 Bahram I | ?–274 | 74 / 58 / 60 | 246 Rhagae | Sasanian prince, later King of Kings | ŠKZ inscription |
| 哈马扎斯普 Amazasp III | ?–? | 74 / 58 / 56 | 248 Mtskheta | King of Iberia | ŠKZ inscription |
| 梯里达三世 Tiridates III | c. 250–c. 330 | 82 / 62 / 70 | 272 Artaxata | King of Armenia | Agathangelos |

#### Africa — 3

| Officer | Lived | W / I / P | Enters | Who they were | Source |
| --- | --- | --- | --- | --- | --- |
| 帕桑 Pasan | ?–? | 42 / 72 / 76 | 242 Meroe | Kushite envoy to Rome | Philae 416 |
| 塔米 Tami | ?–? | 58 / 62 / 66 | 242 Karanog | Temple officer of Lower Nubia | Philae graffiti, FHN III |
| 霍尔纳克 Hornakhtyotef II | ?–? | 40 / 70 / 70 | 238 Karanog | Priest of the Wayekiye family | FHN III |

#### Moor — 3

| Officer | Lived | W / I / P | Enters | Who they were | Source |
| --- | --- | --- | --- | --- | --- |
| 伊利拉森 Ililasen | ?–? | 74 / 46 / 54 | 190 Tingis | Prince of the Baquates | AE 1957, 204 |
| 努富齐 Iulius Nuffuzi | ?–? | 72 / 50 / 56 | 256 Baquates | Prince of the Baquates | IAM 2, 360 |
| 米尔齐 Iulius Mirzi | ?–? | 74 / 44 / 48 | 258 Baquates | Prince of the Baquates, brother of Nuffuzi | IAM 2, 361 |

#### German — 11

| Officer | Lived | W / I / P | Enters | Who they were | Source |
| --- | --- | --- | --- | --- | --- |
| 瓦格尼约 Wagnijo | ?–? | 80 / 50 / 44 | 190 Uppakra | War leader known from his spears | Illerup Ådal runes |
| 尼提约 Nithijo | ?–? | 72 / 60 / 50 | 190 Uppakra | Smith or warrior of the north | Illerup Ådal runes |
| 拉古泽瓦 Laguthewa | ?–? | 78 / 48 / 46 | 190 Uppakra | Warrior of the north | Illerup Ådal runes |
| 瑙洛巴图斯 Naulobatus | ?–? | 80 / 56 / 48 | 250 Chersonesus | Chief of the Heruli | Syncellus |
| 雷斯帕 Respa | ?–? | 76 / 46 / 38 | 246 Goths | Gothic chief | Jordanes 20 |
| 韦杜科 Veduco | ?–? | 74 / 44 / 40 | 246 Goths | Gothic chief | Jordanes 20 |
| 图鲁阿尔 Thuruar | ?–? | 78 / 40 / 36 | 246 Goths | Gothic chief | Jordanes 20 |
| 法斯提达 Fastida | ?–? | 80 / 48 / 46 | 238 Vandals | King of the Gepids | Jordanes 17 |
| 坎纳鲍德斯 Cannabaudes | ?–271 | 82 / 46 / 44 | 254 Goths | King of the Goths | Historia Augusta, Aurelian 22 |
| 塞姆农 Semnon | ?–? | 76 / 48 / 50 | 262 Vandals | Chief of the Longiones | Zosimus 1.67 |
| 伊吉洛 Igillus | ?–? | 74 / 38 / 34 | 262 Vandals | Burgundian or Vandal war leader | Zosimus 1.68 |

#### Sarmatian — 3

| Officer | Lived | W / I / P | Enters | Who they were | Source |
| --- | --- | --- | --- | --- | --- |
| 雷斯库五世 Rhescuporis V | ?–c. 276 | 60 / 66 / 66 | 238 Panticapaeum | King of the Bosporus | Bosporan coins |
| 法尔桑泽斯 Pharsanzes | ?–? | 72 / 54 / 44 | 242 Panticapaeum | Rival king of the Bosporus | Bosporan coins |
| 泰拉涅斯 Teiranes | ?–c. 278 | 66 / 60 / 62 | 260 Panticapaeum | King of the Bosporus | CIRB 36 |

#### Wa — 6

| Officer | Lived | W / I / P | Enters | Who they were | Source |
| --- | --- | --- | --- | --- | --- |
| 誉田别 Homuda-wake | ?–310 | 64 / 72 / 76 | 222 Ito | Legendary Emperor Ōjin | Nihon Shoki 10 |
| 香坂王 Prince Kagosaka | ?–201 | 72 / 44 / 42 | 194 Yamatai | Son of Emperor Chūai | Nihon Shoki 9 |
| 五十迹手 Itote | ?–? | 56 / 62 / 66 | 190 Ito | Lord of Ito | Nihon Shoki 8 |
| 熊鳄 Kumawani | ?–? | 64 / 50 / 56 | 190 Ito | Lord of Oka | Nihon Shoki 8 |
| 千熊长彦 Chikuma Nagahiko | ?–? | 60 / 68 / 72 | 238 Tsushima | Envoy to Baekje and Silla | Nihon Shoki 9 |
| 葛城袭津彦 Katsuragi no Sotsuhiko | ?–? | 78 / 52 / 50 | 205 Yamatai | General, son of Takenouchi no Sukune | Nihon Shoki 9 |

#### Korea — 4

| Officer | Lived | W / I / P | Enters | Who they were | Source |
| --- | --- | --- | --- | --- | --- |
| 然弗 Jungcheon | 224–270 | 72 / 68 / 72 | 243 Gungnae | King of Goguryeo | Samguk Sagi 17 |
| 药卢 Seocheon | ?–292 | 58 / 68 / 74 | 262 Gungnae | King of Goguryeo | Samguk Sagi 17 |
| 达贾 Dalga | ?–292 | 86 / 76 / 68 | 264 Okjeo | Lord Anguk of Goguryeo | Samguk Sagi 17 |
| 阴友 Eumu | ?–271 | 36 / 70 / 80 | 232 Gungnae | Chief minister of Goguryeo | Samguk Sagi 17 |

#### Steppe — 4

| Officer | Lived | W / I / P | Enters | Who they were | Source |
| --- | --- | --- | --- | --- | --- |
| 刘渊 Liu Yuan | c. 251–310 | 80 / 84 / 80 | 270 Pingyang | Commander of the Five Divisions, founder of a new Han | JS 101 |
| 刘宣 Liu Xuan | ?–308 | 40 / 78 / 74 | 252 Pingyang | Wise King of the Right | JS 101 |
| 库贤 Kuxian | ?–? | 62 / 64 / 50 | 248 Yin Mountains | King of the Wuhuan | Wei Shu 1 |
| 悉鹿 Tuoba Xilu | ?–286 | 66 / 52 / 50 | 250 Yin Mountains | Son of Tuoba Liwei | Wei Shu 1 |

#### Tarim — 1

| Officer | Lived | W / I / P | Enters | Who they were | Source |
| --- | --- | --- | --- | --- | --- |
| 龙安 Long An | ?–? | 62 / 58 / 60 | 258 Karasahr | King of Karashahr | JS 97 |

#### India — 2

| Officer | Lived | W / I / P | Enters | Who they were | Source |
| --- | --- | --- | --- | --- | --- |
| 埃胡瓦拉 Ehuvula | ?–? | 62 / 62 / 66 | 248 Amaravati | Ikshvaku king of Andhra | Nagarjunakonda inscriptions |
| 摩诃犀那 Mahasena | ?–c. 304 | 60 / 70 / 82 | 264 Anuradhapura | King of Lanka | Mahavamsa 37 |
