S=lambda t:[x.strip() for x in t.strip().split('\n') if x.strip()]
POSE=dict(
polearm=S("""deep forward lunge, weapon thrust out at chest height, back leg fully stretched
weapon whirled in a circle overhead, body twisted, cloak wrapping round
standing like a rock, weapon planted upright, free hand on the belt
weapon dragged behind along the ground while striding forward, about to sweep up
leaping down from above, weapon point first
one knee on the ground, weapon held level across the body to stop a blow
weapon resting across both shoulders, wrists hooked over it, lazy menace
half turned away, weapon behind the back, head snapping round to look
weapon pulled far back over the shoulder with both hands for a full swing
weapon raised high in one hand as a signal, other arm flung wide
low crawl-like crouch, weapon close to the ground, eyes up
spin on one foot, weapon at full reach, robe opening like a wheel
weapon pointed straight at the viewer, blade huge in front, strong foreshortening
standing on a rock or broken wall, weapon hanging down, looking down at the viewer
riding stance as if on a horse, weapon couched under one arm
walking slowly at the viewer from the front, weapon held low and wide in one hand"""),
sword=S("""sword drawn halfway, thumb on the guard, body coiled
wide cut from low left to high right, follow-through frozen
sword held level at eye height, point forward, free hand along the blade
sword planted in the ground, both hands on the pommel, front view
running at full speed, sword trailing behind
back view, sword hanging loose, face in profile over the shoulder
sword raised to the sky with both hands, about to come down
leaning back from a blow, sword parrying across the face
sword on the shoulder, foot on a fallen helmet, chin up
kneeling after the strike, blade held out to the side, head bowed
turning jump, sword and cloak drawing one large curve
sword pointing down at someone unseen, other hand calling them on"""),
heavy=S("""weapon lifted overhead with both arms, seen from below
weapon dragged by one hand, walking slowly toward the viewer
weapon resting on the ground, leaning on it with folded arms
full side swing, body leaning away against the weight
weapon over one shoulder, other fist forward
stamping down, ground cracking in ink, weapon just landed
sitting on a rock, weapon across the knees, looking up from under the eyebrows
back view, weapon hanging behind the neck, muscles tense, head turned
shoulder charge, weapon held close, head low
catching the balance after a miss, one leg in the air, weapon flying round"""),
bow=S("""full draw toward the edge of the picture, body arched like the bow
kneeling shot, bow held flat
twisting back to shoot behind while running
drawing an arrow from the back, bow lowered, eyes already on the target
aiming steeply upward, back bent
bow raised overhead in one hand after a great shot, laughing
front view, aiming just past the viewer, one eye shut
sitting on a rock, testing the string with one finger"""),
shield=S("""braced behind the shield, only the eyes above the rim, weapon ready
shield thrown wide open, weapon stabbing through the gap
shield bash, whole body flying behind it
shield on the back, weapon in both hands, looking over the shoulder
on one knee under the raised shield as arrows fall
beating the weapon on the shield, shouting, front view"""),
dual=S("""both weapons crossed in front of the chest, eyes over them
one weapon high, one low, body in an S-curve
arms spread wide open, chest offered, inviting attack
jumping with both weapons drawn back
spinning, both weapons at full reach
crouched, one weapon on the ground, the other over the head"""),
mind=S("""standing at ease in strong wind, head turned, the held thing raised to chest height
walking away, looking back over the shoulder with a half smile
sitting on a rock at an angle, one knee up, the held thing resting on it
arm stretched out, pointing at something far away
bent forward over the held thing, completely absorbed
arms opened wide, sleeves like wings, chin lifted
one hand hidden behind the back, the other offering the held thing
writing or drawing in the air with the whole body
stepping down a stair, robe trailing behind, the held thing carried low
kneeling upright, the held thing raised with both hands above the brow
leaning on the held thing like a staff, tired but unbroken
turning sharply as if called by name, sleeves swinging round
front view, still as a statue, eyes on the viewer, only the cloth moving
laughing with the head thrown back, the held thing swinging
pushing against a storm, body slanted, sleeve before the face
one finger raised in the middle of an argument, leaning in"""),
holy=S("""sitting cross-legged, slightly above the ground, the held thing before the heart
walking barefoot in the wind with a long steady step
standing in profile with closed eyes, face to the light
kneeling, the held thing lifted to the sky
turning to bless with an open hand, robe sweeping behind
leaning down to someone small and unseen, smiling
raising the held thing against a dark cloud of ink
sitting on a stone, reading, one foot swinging free"""),
ruler=S("""seated on a rock like a throne, leaning forward, elbow on one knee
rising from a seat, one hand still on it, the other commanding
standing on a height, cloak spread, looking down
front view, hands on the planted weapon or sceptre, feet wide
turning away in anger, cloak whipping round, face in profile
reaching out with an open palm to give or to take
walking down toward the viewer with long slow steps
back three-quarter view, looking over a land, face half visible"""))
CLASS=[('bow','bow|crossbow|catapult'),('shield','shield'),('dual','pair of|two |both |twin'),('heavy','mace|club|hammer|axe|flail|chain|mallet|pick|sledge|maul'),('sword','sword|sabre|blade|falx|knife|cutlass|dagger|cleaver'),('polearm','spear|lance|glaive|halberd|trident|javelin|fork|pike|goad|falx|standard|paddle|whip')]
SIZE=dict(polearm='1.15 to 1.3 times body height, the head alone as long as the forearm and hand, or longer, and wider than the palm',sword='0.8 to 1.0 times body height, blade at least a hand wide, heavy guard and pommel',heavy='head bigger than the owner\'s own head, haft as thick as the wrist',bow='as tall as the owner, limbs thick as the wrist, arrows as long as the arm with broad heads',shield='covers the body from chin to knee, thick rim, scars of old blows; the weapon beside it is just as big',dual='each one as long as the leg, thick and heavy, both fully visible',mind='large enough to change the outline: at least as wide as the shoulders or as long as the arm',holy='large and simple, at least as wide as the shoulders or taller than the person',ruler='the grandest thing in the picture: wide, heavy and richly made')
