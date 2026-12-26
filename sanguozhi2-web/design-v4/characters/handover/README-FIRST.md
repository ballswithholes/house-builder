# Start here

This folder has everything needed to paint the remaining characters in the same style as the 33 Shu officers.

- **1,217 people** are still to paint.
- **31 finished pictures** should be painted again with your four points: bigger weapons, more directions, more poses, closer to Guan Yu. These are the 26 samples and five early test pictures (Cao Cao, Dian Wei, Zhang Liao, Xiahou Dun, Sima Yi).

> **On GitHub this folder holds the texts, lists and tools only.** The reference pictures (`1-put-in-project/REF-01 … REF-09`, `3-more-references`) come with the zip `GPT-HANDOVER.zip`.

## Set up the project (once)

1. Make a new project in ChatGPT.
2. Open `PROJECT-INSTRUCTIONS.txt` and paste its text into the project's instructions.
3. Upload all 12 files from `1-put-in-project` to the project. That fits the limit of the paid plans. The free plan allows fewer files; there, leave out `ALL-CHARACTERS.csv` and REF-03 to REF-06.

## Paint

1. Start a new chat in the project for each batch file. Attach one file from `2-character-batches`.
2. Attach `REF-01-guanyu-figure.png` to the first message as well. Image models copy a style much better from a picture in the chat than from a project file.
3. Write: **"Paint the first person in this batch: figure first, then portrait."**
4. Then write **"next"** for each person.
5. If the style drifts after many pictures, start a new chat and attach REF-01 again.

Try three people first: Zhang Ren (`batch-03`), Zhou Yu (`batch-01`) and one from another region. Put them beside Guan Yu before you go on.

## What to paint first

| Step | People | Pictures each | Pictures |
|---|---|---|---|
| 1 | batch 00: repaint 31 | 2 (figure and portrait) | 62 |
| 2 | batches 01–06: the 207 best-known | 2 | 414 |
| 3 | batches 07–39: the other 1,010 | 2 | 2,020 |
| 4 | the 207 best-known, for 3D and battle | 3 more | 621 |
| 5 | movement masks | 1 | leave these for now |

Figure and portrait are enough to put a person into the game. The game keeps its old drawing for anybody who is not painted yet, so you can stop at any point.

## Save the pictures

- Save each picture under the name the chat gives, for example `zhangren-hero.png` and `zhangren-face.png`. The short name must match the entry exactly.
- Put them all into `4-finished`. Tick them off in `PROGRESS.csv` if you like.
- Bring the pictures back to the game chat, one zip per batch. They are resized, cut out, brought to the same colour strength and put into the game there.

## What is in the folder

| Folder | Content |
|---|---|
| `1-put-in-project` | rules, prompts, a table of all 1,248 people, and nine reference pictures |
| `2-character-batches` | 40 files with 20 to 39 people each. For everybody: background, who they are, when and for whom they serve in the game, stats, traits, special skill, face, clothes, weapon and its size, pose, direction of figure and portrait |
| `3-more-references` | every Shu officer and every sample as a single picture |
| `4-finished` | empty, for the results, with the progress table |

Two more zips, `full-picture-sets-shu-33` and `full-picture-sets-samples-26`, hold all five pictures of every finished character: figure, portrait, four views, parts, battle poses (Bardaisan has no battle poses yet).

## Good to know

- 131 famous Chinese officers had no background text in the game. Those texts are new and marked **(new text)**.
- For the 207 best-known and those 131 officers, look, weapon and pose were written one by one. For the other 920 or so, they were put together from lists for each people and checked for repeats. Change anything that does not fit the story; the background always wins.
- ★ marks the best-known people.

## For the game chat: putting pictures into the game

`python3 tools/intake.py <folder or zip>` cuts out white backgrounds, fits the figure, works out what moves in the wind (`automask.py`, learned from the 59 painted masks) and writes `art/ch/<id>.js`, `-f.webp`, `-s.webp`. Then copy the printed line into `WHO` in `js/paint-char.js`. If a weapon bends, add a line to `STILL` in `intake.py`.
