# English interface — glossary and style guide

The English interface (setting 界面语言 / Language) is produced by `js/i18n.js` at run time: it watches the page
and replaces Chinese text with English from `js/i18n-en.js`, which `tools/i18n-build.js` generates from the
files in `i18n/en/`. The Chinese text in the code stays as it is.

Pipeline: `tools/i18n-extract.js` → `i18n/strings.json` → `tools/i18n-chunks.js` → `i18n/src/chunk-NN.json`
(source batches) → translators write `i18n/en/chunk-NN.json` → `tools/i18n-check.js NN` → `tools/i18n-build.js`.

## Format

- Each batch `i18n/src/chunk-NN.json` maps a Chinese source string to a hint (the file it comes from, or what an
  item text is). The translation `i18n/en/chunk-NN.json` maps the **same source string** (copied exactly, as the
  JSON key) to the English text. A batch may be written as several files, `chunk-NN-a.json`, `chunk-NN-b.json`, …
- Placeholders `{0}`, `{1}`, `{name}`, … stand for values filled in at run time (names, numbers, other text).
  Keep every placeholder exactly as written; you may move them where English word order needs them.
- Many source strings are **fragments** of a longer sentence that the code assembles (the code split it at HTML
  tags, line breaks or variables). Translate a fragment so that it still reads naturally when joined to its
  neighbours, and keep its leading or trailing punctuation role (an opening bracket stays an opening bracket,
  a trailing "：" becomes ": ", a leading "·" stays "·").
- Keep numbers, ASCII symbols, `+ − × % / ·`, arrows and emoji unchanged.
- Chinese punctuation becomes English punctuation: `，`→`, ` `。`→`. ` `：`→`: ` `；`→`; ` `！`→`! ` `？`→`? `
  `（）`→`()` `「」`/`『』`/`“”`→ double quotes `"…"` `、`→`, ` `……`→`…` `——`→` — `.
- No Chinese characters (or Japanese kana) may remain in a translation. Lines in another language (for example
  Japanese battle cries in `voice-data.js`) are translated into English too: they are shown as subtitles.

## Style

- Plain, modern, concise English, with a light classical flavour in story and flavour text. Not archaic.
- **Short labels stay short.** A source of one or two characters is a button, a stat or a column heading: aim for
  at most about 9 letters (use the abbreviations below). Command buttons use Title Case ("End Month"); messages
  and descriptions use sentence case.
- Second person for instructions ("Choose a city"), no exclamation marks unless the source has them.
- Skill, special-move, combo and item names: evocative, 1–4 words, Title Case ("Crimson Hare Thunder",
  "Dragon Coil Cut"). Translate the meaning; don't transliterate unless it is a proper name.
- Official titles: use the usual English renderings for the Han dynasty (Rafe de Crespigny's style):
  丞相 Chancellor, 大将军 General-in-Chief, 骠骑将军 General of Agile Cavalry, 车骑将军 General of Chariots and
  Cavalry, 卫将军 General of the Guards, 前/后/左/右将军 General of the Van / Rear / Left / Right, 太尉 Grand
  Commandant, 司徒 Minister over the Masses, 司空 Minister of Works, 州牧 Provincial Governor, 刺史 Inspector,
  太守 Governor, 校尉 Colonel, 中郎将 General of the Household, 都尉 Commandant, 军师 Military Adviser,
  从事 Attendant Officer, 主簿 Registrar. Ranks 九品 … 一品 → "Rank 9" … "Rank 1". Foreign titles keep their
  own English forms (Satrap, Legate, Shahanshah, Khagan / Chanyu for 单于, Queen for 女王 …).
- People and places: use `i18n/en/names-han.json` (pinyin) and `i18n/en/names-world.json` (the others). In
  sentences about a ruler's realm, "曹操军" is "Cao Cao's army" and "曹操" alone may stand for the realm.

## Glossary (use these exactly)

| 中文 | English | 中文 | English | 中文 | English |
|---|---|---|---|---|---|
| 武 / 武力 | War | 智 / 智力 | Int / Intellect | 政 / 政治 | Pol / Politics |
| 德 | Virtue | 魅力 | Charisma | 人望 | Fame |
| 土地 | Land | 产业 | Industry | 町 | Town |
| 民心 | Support | 兵 / 兵力 | Troops | 训 / 训练度 | Training |
| 金 | Gold | 粮 | Food | 城防 | Defense |
| 士气 | Morale | 令 | Orders | 忠诚 | Loyalty |
| 君主 | Ruler | 太守 | Governor | 武将 | Officer |
| 主将 | Commander | 军师 | Adviser | 在野 | Free officer |
| 单挑 | Duel | 计策 | Tactic(s) | 必杀 / 必杀技 | Special |
| 火计 | Fire Attack | 落石 | Rockfall | 伏兵 | Ambush |
| 委任 | Delegate | 亲自指挥 | Command in person | 撤退 | Retreat |
| 出征 | March | 征兵 | Draft | 训练 | Drill |
| 开发 | Develop | 营建 | Build | 搜索 | Search |
| 登用 | Recruit | 赏赐 | Reward | 任命 | Appoint |
| 移动 | Move | 输送 | Transport | 交易 | Trade |
| 市场 | Market | 通商 | Caravan | 探索 | Explore |
| 外交 | Diplomacy | 邦交 | Relations | 同盟 | Alliance |
| 婚盟 | Marriage pact | 受贡 | Tribute | 停战 | Truce |
| 入城 | Enter City | 出城 | Leave City | 全景 | Overview |
| 结束本月 | End Month | 武林大会 | Martial Tournament | 声望 | Prestige |
| 官职 | Office | 爵位 | Rank | 等阶 / 品 | Rank |
| 装备 | Gear | 兵器 | Weapon | 甲胄 | Armor |
| 坐骑 | Mount | 宝物 | Treasure | 宝具 | Relic power |
| 会心 | Critical | 招式 | Move | 连招 | Combo |
| 阵形 / 阵 | Formation | 骑兵 | Cavalry | 弓兵 | Archers |
| 步兵 | Infantry | 水军 | Navy | 攻城 | Siege |
| 城池 / 城 | City | 州 | Province | 剧本 | Scenario |
| 存档 | Save | 读档 | Load | 设置 | Settings |
| 回合 | Turn | 本月 | This month | 年 / 月 | Year / Month |
| 战报 | Report | 史记 | Chronicle | 事件 | Event |
| 俘虏 | Captive | 处斩 | Execute | 释放 | Release |
| 劝降 | Persuade | 离间 | Sow discord | 内应 | Insider |
| 骂阵 | Taunt | 鼓舞 | Rally | 混乱 | Confusion |
| 溃散 | Routed | 阵亡 | Slain | 负伤 | Wounded |
