# Prompts for each kind of picture

Fill the words in [BRACKETS] from the entry. These are the prompts that made the 33 Shu officers, changed for the four main points in RULES.md.

## Which pictures, in which order

| No. | Picture | File name | Shape | Background | Needed for |
|---|---|---|---|---|---|
| 1 | Figure | `<id>-hero.png` | tall 2:3, 1024 × 1536 or larger | transparent, or else plain white | the character screen |
| 2 | Portrait | `<id>-face.png` | square, 1024 × 1024 or larger | pale paper with grey ink | every list and card in the game |
| 3 | Four views | `<id>-turn.png` | wide 3:2, 1536 × 1024 or larger | plain light grey | the 3D model |
| 4 | Parts | `<id>-parts.png` | wide 3:2 | plain light grey | the 3D model |
| 5 | Battle poses | `<id>-pose.png` | wide 3:2 | transparent, or else plain white | the 2D battle |
| 6 | Movement mask | `<id>-mask.png` | same size as the figure | black | cloth and hair moving in the wind |

**Pictures 1 and 2 are enough to put a person into the game.** Paint them for everybody first, then 3 to 5 for the best-known. Leave 6 to the very end.

- `<id>` is the short name at the top of each entry, for example `zhangren`. Do not change it. The game finds the picture by this name.
- PNG or WEBP are both fine. Bigger is better: the Shu originals are 1536 × 2304.
- If a transparent background is not possible, use plain pure white without a shadow. It is cut out later.

## The style text

Put this at the end of prompts 1 and 2. It is called [STYLE] below.

> Style: exactly the bold expressive Chinese ink-wash painting of the reference picture: strong clear colour accents, bold wet black brush contours that swell and taper, deep black and grey ink washes pooling in the folds and at the lower hems, lower hems that fade into ink splashes and flying drops, visible brush energy, clear readable face, touches of gold leaf on heavy sculpted metal. Contour lines stay unbroken, never dashed, dotted or stitched. All edges smooth and continuous.

## 1. Figure

**Input picture:** REF-01 (Guan Yu's figure).

> Paint a completely new full-length figure. The picture shows only the painting style, the weight and the strength to match; do not copy its face, clothes, ornaments, weapon, colours or pose. The figure is [NAME], a [MAN/WOMAN] of about [AGE], [PEOPLE], about the year [YEAR]. [BUILD, FACE, HAIR AND HEADWEAR]. Expression: [EXPRESSION]. Clothes: [CLOTHES AND COLOURS]. Weapon or held thing: [WEAPON], deliberately oversized and threatening: [WEAPON SIZE]. One detail from the person's story: [DETAIL]. Faithful to the dress, armour and ornament of this people and time. Pose: [POSE]. The body and face are [FIGURE FACES]; cloth and hair blow the other way. Dynamic, heavy, dangerous, clear outline, unlike a normal standing pose. One single figure, the whole body from head to feet and the whole weapon inside the picture with clear empty margin on all four sides, nothing cut off by the picture edge, both hands correct with five fingers closed round what they hold, isolated on a fully transparent background, no ground, no shadow, no text, no seal. [STYLE]

**Second pass.** All Shu figures were painted twice. The second pass made edges cleaner, blacks deeper and colours clearer. Do it whenever the first result looks thin, pale or rough. Input pictures: your first result, then REF-01.

> Repaint the figure of the first picture with the same face, skin tone, costume, colours, weapon, grip, direction and pose, but in a bolder, wetter ink painting manner: deep black ink pools in the folds, soft grey washes at the hems that dissolve into a few splashes and drops, strong clear colours. The second picture only shows that manner and strength, not the person. Every cloth edge, hem and ribbon is one smooth continuous brush line that swells and tapers, with clean fine embroidery; no serrated, scalloped, beaded, dotted or stitched edges anywhere. Same framing, transparent background, no text.

### 1b. Repaint of a sample (batch 00)

**Input pictures:** the sample figure from `3-more-references/samples-to-redo`, then REF-01.

> Paint a new full-length figure of the person in the first picture: exactly the same person, same face, skin tone, age, headwear, clothes and colours. The second picture only shows the weight, the deep black ink and the strength to match, not the person. New weapon size: [WEAPON], deliberately oversized and threatening: [WEAPON SIZE]. New pose, completely different from the first picture: [POSE]. The body and face are [FIGURE FACES]; cloth and hair blow the other way. One single figure, the whole body and the whole weapon inside the picture with clear empty margin on all four sides, both hands correct, isolated on a fully transparent background, no ground, no shadow, no text, no seal. [STYLE]

## 2. Portrait

**Input pictures:** the finished figure, then REF-02 (Guan Yu's portrait).

> Paint a head-and-shoulders portrait of the person in the first picture: same face, same skin tone, same hair, headwear and clothes. The second picture only shows the painting style and framing to match, not the person: do not take over its features, skin, beard or direction. Large face in the upper middle, [PORTRAIT FACES], the top of the headwear fully inside the picture, shoulders filling the bottom, no weapon in front of the face. Expression: [EXPRESSION]. Background: pale rice paper with soft grey ink washes and a few ink drops with a faint hint of the main colour. Square picture filled edge to edge, no frame, no text, no seal. [STYLE]

Framing: the eyes sit about 40 % down from the top. The face, from chin to hairline, is about a third of the picture height. The game also shows this picture at the size of a thumbnail, so the face must read when it is small.

## 3. Four views for the 3D model

**Input pictures:** the finished figure, then the finished portrait. Example: REF-03.

> Make a character model sheet for a 3D artist of the person in the first picture (face close up in the second picture). Exactly four full-length views of the same person side by side at exactly the same scale, feet on the same line, heads on the same line: 1 straight front, 2 exact left side with the nose pointing to the left edge of the picture, 3 straight back, 4 three-quarter front. Neutral standing A-pose in every view: legs slightly apart, straight arms held about 35 degrees away from the body, empty open hands, calm closed mouth. Cloth and hair hang naturally with no wind, cloak hanging straight at the back, no weapon, nothing held. Costume, armour, colours and headwear identical in all four views and to the first picture. Orthographic view without perspective, flat even light, no cast shadows, plain light grey background, no text, no labels. Painted in the same ink-and-colour style with clean closed outlines and clear colour areas.

## 4. Parts for the 3D model

**Input pictures:** the finished figure, then the four views. Example: REF-04.

> Make a parts sheet for a 3D artist for the person in the pictures. Plain light grey background, flat even light, orthographic, every item separate with clear empty space around it, nothing overlapping, no text, no labels. Top row, left to right: the head straight front, the head exact left side, the head straight back, all three at the same size with headwear and beard if there is one; then the headwear or hair ornament alone. Middle row: the whole weapon or held items lying horizontally in full length, side view; under it the same seen from the edge or from above, thinner. Bottom row: chest armour or main robe front laid out alone; one shoulder guard or sleeve; belt with buckle; one boot or shoe from the side; a square flat tile of the main cloth pattern; a square flat tile of the armour or second fabric pattern; a strip of six plain square colour swatches of the main colours. Same colours and details as in the pictures, clean closed outlines, painted in the same ink-and-colour style.

## 5. Battle poses

**Input pictures:** the finished figure, then the four views. Example: REF-05. Here everybody faces right, because the game mirrors the picture itself.

> Make a battle sprite sheet of the person in the pictures for a 2D side-view battle game. Exactly 8 full-length figures of the same person in a strict grid of 4 columns and 2 rows, every figure at exactly the same scale, whole body and whole weapon inside its own cell with wide empty space around, nothing overlapping or touching a neighbour. All seen exactly from the side, facing right. Row 1: 1 ready fighting stance; 2 walking, left foot forward; 3 walking, right foot forward; 4 winding up for an attack with the person's own weapon or held item pulled back. Row 2: 5 the attack at its full reach to the right; 6 the special skill, dramatic pose with a sweep of ink and gold light around the weapon; 7 hit and thrown back; 8 defeated, down on one knee with head low. In every row the feet stand on the same line. Costume, face, colours and weapon identical in every figure and to the first picture. Isolated on a fully transparent background, no ground, no shadow, no text. Painted in the same ink-and-colour style, long smooth unbroken contour lines, clear readable silhouette at small size.

For figure 6, use the **Special skill** line and its colour from the entry.

## 6. Movement mask (last, only if there is time)

**Input picture:** the finished figure. Example: REF-06.

> Turn this picture into a flat black and white mask with exactly the same outline, size and position, nothing moved. Pure white: hair ends, beard tips, cape, sashes, ribbons, loose robe skirts and sleeves, tassels, feathers, ink splashes. Pure black: face, head, headwear, neck, hands, armour, belt, legs, boots, the whole weapon and everything held, and the background. Only flat black and flat white areas, no grey, no outlines, no texture. The background is solid black, not transparent.

## A finished example: Zhang Ren's figure

> Paint a completely new full-length figure. The picture shows only the painting style, the weight and the strength to match; do not copy its face, clothes, ornaments, weapon, colours or pose. The figure is Zhang Ren, a man of about 36, a Han Chinese general from Shu, about the year 211. Dark lean face, bright eyes, tight moustache, iron helmet with green plume. Expression: proud lifted chin, cold steady eyes. Clothes: dark bronze and deep green armour. Weapon or held thing: a tall war bow and an iron spear with a long triangular head, deliberately oversized and threatening: the bow as tall as he is with limbs as thick as his wrist, the spearhead longer than his forearm and wider than his palm. One detail from the person's story: one black phoenix feather tied to the spear, for the ambush at Fallen Phoenix Slope. Faithful to the dress, armour and ornament of this people and time. Pose: on a cliff edge, arm falling to give the signal to shoot. The body and face are turned toward the LEFT edge of the picture; cloth and hair blow the other way. Dynamic, heavy, dangerous, clear outline, unlike a normal standing pose. One single figure, the whole body from head to feet and the whole weapon inside the picture with clear empty margin on all four sides, nothing cut off by the picture edge, both hands correct with five fingers closed round what they hold, isolated on a fully transparent background, no ground, no shadow, no text, no seal. Style: exactly the bold expressive Chinese ink-wash painting of the reference picture: strong clear colour accents, bold wet black brush contours that swell and taper, deep black and grey ink washes pooling in the folds and at the lower hems, lower hems that fade into ink splashes and flying drops, visible brush energy, clear readable face, touches of gold leaf on heavy sculpted metal. Contour lines stay unbroken, never dashed, dotted or stitched. All edges smooth and continuous.
