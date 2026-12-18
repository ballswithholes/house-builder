# Still needs integration

This pack is source material. These are the things it does not include, or that your engine has to decide.

## Not in the pack

1. **Animations.** The models carry the skeleton and the rest pose only. In the game, animation is procedural code (idle, walk, attack and duel poses are computed each frame), so there are no clips to bake. Your engine's own animations need to be retargeted onto the 32-bone skeleton, or the characters redrawn as 2D sprites from the turnaround views.
2. **Move lists and frame data.** Only the four 单挑模式 fighters (关羽, 诸葛亮, 黄忠, 许褚) have fighting-game moves with frame timings, in their `duelMode` field (60 fps). Every other character has stats, a weapon style and a signature special, but no move list.
3. **Ink outline.** The black brush outline the game draws is a render effect, not geometry. Re-create it with an outline shader or inverted hull if you want the same look.
4. **Textures.** Colour is per-vertex. There are no texture maps or UVs to paint on.
5. **Voices.** Each character's voice profile is included, but not the audio. The voice packs are in the game at `sanguozhi2-web/voice/` (base64 Opus, one file per language and voice type).
6. **Hitboxes, hurtboxes and grip angles for 2D.** The pack gives the 3D grip bone (`gripR`) and weapon length. Hitboxes, sprite pivots and per-frame grip anchors depend on your engine.

## Data gaps

- **Bios for the classic cast.** The game has no bio text for its 162 classic-scenario generals (吕布, 曹操, 刘备, 关羽…). Short bios were written for this pack. Their `bioSource` is `written for this export`. The other 632 bios come from the game itself.
- **Bios are in Chinese only.** Names have English forms (`nameEn`), but the history text does not.
- **Birth and death years** are `null` where the record is unknown or disputed.
- **Fiction and legend** are flagged in `historicity`: 647 characters are `historical`, 52 are `legendary` (figures from myth and saga, e.g. 神功皇后, 日本武尊, 梅芙, 芬恩), 7 come from *Romance of the Three Kingdoms* only (祝融夫人, 周仓, 兀突骨, 孟优, 带来洞主, 武安国, 潘凤), and 鲁宗 is an original hidden officer of the 1991 game. 87 world-scenario characters have no flag in the game data (`null`).
- **Stats differ by scenario.** A character in both scenarios has two entries in `scenarios[]`. The first is the world scenario (天下大势).
- **Gear is the starting loadout** of a new game. In play, gear changes as items are found, bought or won.
- **Faction colour** is baked into some costume parts (`appearance.colors.faction`). Re-tint those parts if a character changes sides in your game.

## Character design notes

- Height and build vary per character (`body.heightScale`, `body.build`, `body.fat`); `heightScale` 1.0 is the game's average adult.
- Faces in the views and portrait are the game's chosen style. The 3D model has the same head as the game's figures.
- `duelLook` is the simpler look record some of the game's duel screens use. The 3D model is the more detailed reference.
