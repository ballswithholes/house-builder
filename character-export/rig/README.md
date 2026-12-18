# Rig test: drive a static character GLB with the game's skeleton and clips

Takes a static model, such as `LuBu-T3.glb` (no skin, no animation), and rebinds it to the game's own 32-bone figure for the same general. It renders the result with the game's clips and exports a rigged, animated GLB. The game is not changed: `rig.html` only loads the game's scripts to build the figure and sample its clips.

## Run

```
python3 -m http.server 8765 --bind 127.0.0.1          # from the repo root
node character-export/rig/run-rig.mjs --glb ../out/rigtest/LuBu-T3.glb --general 吕布 --out character-export/out/rig-lubu
```

Outputs:

- `sheet.png`: 12 key poses. The game's figure is on the left, the model on the right.
- `reel.mp4` / `reel.gif`: 17 clips side by side.
- `<name>-rigged.glb`: the model skinned to the game skeleton, with the authored materials and all 45 game clips baked in at 30 fps.

`--steps sheet,reel,glb` picks which outputs to make.

## How it works

1. Builds the game figure for `--general` at its idle pose.
2. Matches the game's pole axis and blade plane to the model's weapon shaft. Two-bone IK then puts the right hand on the model's right fist, the left hand on the left fist and the ankles inside the boots. This IK'd pose becomes the bind pose.
3. Copies skin weights from the 6 nearest points of the game's posed body, distance-weighted, keeping the top 4 bones. Two exceptions:
   - Anything above the crown, such as plumes, is pinned to the head.
   - Cape vertices (`silk:back`) never take arm bones.
4. Attaches the weapon to the right grip socket. By default it slides along its own shaft so the butt sits as far below the hand as on the game's weapon. This matches the clips' reach and ground clearance.

## Assumptions and limits

- The model is in the game's frame: metres, Y up, facing +Z, feet at y = 0.
- The model holds a pole weapon in the right fist.
- The weapon is a separate node. It is matched by `?weapon=<regex>`; if nothing matches, the smaller top-level mesh is used.
- Skin is found by `?skin=<regex>` on material names.
- Sleeve cloth that fills the gap between a lowered arm and the torso gets blended arm/chest weights. In overhead swings (`heavy`) it stretches. A model that ships its own skin weights, or a heat-diffusion weight pass, would fix this.
- Previews draw the model unlit, because its textures are painted with lighting. The exported GLB keeps the authored materials.
- `weightsViz()` in the page colours each vertex by its strongest bone, for debugging.
