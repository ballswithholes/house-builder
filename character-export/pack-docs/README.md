# 三国志 · 霸王的世界 — character reference pack

{COUNT} characters from the game, each with its current 3D model, looks, costume, weapon, history and stats.
Everything was taken from the game's own code and data, so it matches what the game shows today.
Nothing here is mapped to another engine's rig: use it as reference and source material.

## Contents

```
README.md                  this file
NEEDS-INTEGRATION.md       gaps and things your engine has to decide
characters.csv             one row per character (opens in Excel / Sheets; UTF-8)
characters.json            the same index as JSON
preview/index.html         searchable gallery: click a card for all views, portrait and bio
preview/sheet-NN.png       contact sheets, 80 characters each, all at the same scale
characters/NNNN_名字/
    character.json         everything about the character (schema below)
    model.glb              rigged 3D model (glTF 2.0 binary)
    portrait.png           the in-game portrait, 256 × 256
    view-front.png         turnaround renders, 820 × 820, transparent background
    view-three-quarter.png
    view-side.png
    view-back.png
```

`NNNN` is the character's id in this pack (the world scenario's order first, then the classic-only characters).
Folder names use the Chinese name, which is unique.

## Turnaround views

- Orthographic camera, idle pose, the game's ink style and lighting.
- **Shared scale: 230 px per metre** for every character, so heights compare directly across files.
- The feet stand on a ground line **34 px above the bottom edge**; the body is centred horizontally (x = 410).
- `front` faces the viewer. `three-quarter` is turned 32° and `side` 90° toward screen-left. `back` is 180°.
- Plumes, polearms and banners can reach above the head; `body.extent_m` gives the full bounding box.

## The 3D model (`model.glb`)

- glTF 2.0 binary, metres, Y up, facing +Z, feet at y = 0. Opens in Blender, three.js, Babylon, Unity (glTFast) and Godot.
- The body is one skinned mesh on the same 32-bone skeleton for every character: `root, pelvis, spine, chest, neck, head, clavL/R, shL/R` (shoulder plates), `dlL/R` (deltoids), `upperArmL/R, foreArmL/R, handL/R, thighL/R, shinL/R, footL/R, cape1–3, skirtF, skirtB, hair1, plume1–2`. Bones a character doesn't use (a cape, plumes) are still present, just carry no weight.
- Empty attachment nodes: `headTop`, `gripL`, `gripR`, `shieldL`, `back`.
- The weapon is a separate rigid mesh parented to `gripR`, so it follows the right hand and is easy to swap. A shield, when the character has one, is part of the body mesh and follows the left arm.
- Colours are per-vertex (`COLOR_0`) on a plain matte material: there are no textures. The game's black ink outline is a render effect, not geometry: draw it in your engine (inverted-hull or edge shader).
- Bind pose is the game's rest pose. There are no baked animation clips (see NEEDS-INTEGRATION.md).

## `character.json`

| Field | Meaning |
|---|---|
| `id`, `name`, `nameEn` | Pack id, Chinese name, English name as the game shows it |
| `fullName`, `nativeName` | Name with courtesy name (字); traditional characters + romanisation |
| `role` | Positions held, in short |
| `history` | Background bio (Chinese). `bioSource` says whether it comes from the game or was written for this pack |
| `gameLiberties` | Where the game departs from the historical record, if anywhere |
| `historicity` | `historical`, `legendary`, `Romance of the Three Kingdoms (fiction)`, `original game character`, or `null` when the game data has no flag |
| `sex`, `born`, `died`, `ageAtStart` | Years are CE; `null` means unknown or disputed. `ageAtStart` is the age the game draws them at |
| `culture`, `cultureEn` | One of 18 cultures (han, nanman, wa, yi, korea, steppe, seasia, tarim, kushan, persia, arab, roman, celt, german, sarmatian, india, africa, moor) |
| `body` | `height_m` (soles to the top of the head), `heightScale` (1 = average adult), `build` (shoulder/limb breadth), `fat`, `skin` (hex), `extent_m` (full bounding box including weapon and plumes) |
| `appearance` | The look recipe the game builds the model from: `headStyle`, `hair`, `beard`, `mustache`, `headwear`, `accessories`, `marks` (scars etc.), `outfit` (`type` + every costume layer: torso, skirt, sleeves, pauldrons, bracers, legs, greaves, boots, tabard, cape…), `colors` (every material colour as hex, plus the faction colour), `backBow`, `quiver`, `ribbons` |
| `weapon` | The weapon the model carries: `id`, `name`, `nameEn`, `style` (`pole`, `one`, `dual`, `bow`, `fan`), `length_m` |
| `shield` | Shield type, or `null` |
| `duelLook` | A simpler look record some of the game's duel screens use (helmet, armour colour, torso type, weapon family) |
| `signatureLine` | The character's signature voice line, when they have one |
| `signatureSpecial` | Their signature battle special: name, kind, power, range, effects, colour and battle cry |
| `voice` | Voice profile: language, voice pack, age band, temperament |
| `scenarios[]` | One entry per scenario the character appears in. `stats`: `war` (武力), `intel` (智力), `pol` (政治), each 0–100, plus `loyalty`, `troops`, `training`, `level`. Also `faction`, `city`, `tactics`, `specials`, and `gear` (equipped weapon, off-hand, armour, helmet, mount and treasure, each with rarity and stat bonuses; keys starting with `d` apply in duels) |
| `duelMode` | For the four 单挑模式 fighters (关羽, 诸葛亮, 黄忠, 许褚): their fighter data and move list at 60 fps. `null` for everyone else |
| `files` | The files in this folder and the view scale |

## Rebuilding the pack

The tools live in `character-export/` in the game repository and never change the game:

```
python3 -m http.server 8765 --bind 127.0.0.1     # from the repository root
node character-export/run-export.mjs             # writes character-export/out/characters (needs Playwright)
python3 character-export/pack.py                 # writes character-export/out/sanguozhi-characters.zip (needs Pillow)
```

`model.glb` is written with three.js's GLTFExporter (MIT licence, see LICENSE-three.txt).
