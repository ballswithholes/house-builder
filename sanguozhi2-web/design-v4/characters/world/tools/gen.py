import sys,subprocess,base64,json,time,os,concurrent.futures as cf
from spec import *
from PIL import Image
def job(kind,k):
    out=f'{k}-{kind}{os.environ.get("X","")}.webp';f=PEO[k][1]=='f'
    man,he,his,him,He=('woman','she','her','her','She') if f else ('man','he','his','him','He');W=who(k)
    people=" Faithful to the dress, armour and ornament of this people and time; no Chinese clothing, no dragon or lion-mask ornaments that are not described." if PEO[k][0]!='zhongyuan' and k!='caiyan' else ''
    if kind=='hero':
        st=['soft-'+os.environ.get('S','guan')+'.webp'];v1=f'v1/{k}-hero.webp'
        if os.environ.get('V')=='1':out=v1;ins=st;lead=f"Paint a completely new full-length figure. The picture shows only the painting style to match; do not copy its face, clothes, ornaments, weapon, colours or pose. {He} is "
        elif os.environ.get('FACE'):ins=[v1,f'{k}-face.webp']+st;lead=f"Repaint the figure of the first picture with the same costume, colours, weapon, grip, head direction and pose, but give {him} the face of the second picture: exactly that person, same age and features. Paint in a bolder, wetter ink painting manner as in the third picture, which only shows that manner: deep black ink pools in the folds, soft grey washes at the hems that dissolve into a few splashes and drops, strong clear colours. Every cloth edge, hem and ribbon is one smooth continuous brush line that swells and tapers; no serrated, scalloped, beaded, dotted or stitched edges anywhere. {He} is "
        else:ins=[v1]+st;lead=f"Repaint the figure of the first picture with the same face, skin tone, costume, colours, weapon, grip and pose, but in a bolder, wetter ink painting manner: deep black ink pools in the folds, soft grey washes at the hems that dissolve into a few splashes and drops, strong clear colours. The second picture only shows that manner, not the person. Every cloth edge, hem and ribbon is one smooth continuous brush line that swells and tapers, with clean fine embroidery; no serrated, scalloped, beaded, dotted or stitched edges anywhere. {He} is "
        fix=os.environ.get('FIX',FIX.get(k,''))
        p=lead+W+people+f" Pose: {C[k][9]}. {fix}One single figure, the whole body from head to feet and the whole weapon inside the picture with clear empty margin on all four sides, cloak, hair and ribbons complete and never cut off by the picture edge, cloth and hair moving in the wind to the right, isolated on a fully transparent background, no ground, no text, no seal. "+STYLE.replace('dry-brush cloth edges that break into','lower hems that fade into')+' All edges smooth and continuous.'
        return out,os.environ.get('Z','1536x2304'),p,1,ins
    ref=[f'{k}-hero.webp']
    if kind=='face':
        ins=ref+['df'+os.environ.get('D','3' if f or 'shaven' in C[k][5].split(',')[-1] or 'smooth' in C[k][5] else '1')+'.webp']
        p=f"Paint a head-and-shoulders portrait of the {man} in the first picture: same face, same skin tone, same hair, headwear and clothes. The second picture only shows the painting style and framing to match, not the person: do not take over its features, skin or beard. {He} is {W} Large face centred in the upper middle, three-quarter view, the top of the headwear fully inside the picture, shoulders filling the bottom, no weapon in front of the face. {FF.get(k,'')}Background: pale rice paper with soft grey ink washes and a few ink drops with a faint hint of {his} main colour. Square picture filled edge to edge, no frame, no text, no seal. "+STYLE
        return out,'1024x1024',p,0,ins
    if kind=='turn':
        p=f"Make a character model sheet for a 3D artist of the {man} in the first picture ({his} face close up in the second picture). {He} is {W} Exactly four full-length views of the same {man} side by side at exactly the same scale, feet on the same line, heads on the same line: 1 straight front, 2 exact left side with the nose pointing to the left edge of the picture, 3 straight back, 4 three-quarter front. Neutral standing A-pose in every view: legs slightly apart, straight arms held about 35 degrees away from the body, empty open hands, calm closed mouth. Cloth and hair hang naturally with no wind, cloak hanging straight at the back, no weapon, nothing held. Costume, armour, colours and headwear identical in all four views and to the first picture. Orthographic view without perspective, flat even light, no cast shadows, plain light grey background, no text, no labels. Painted in the same ink-and-colour style with clean closed outlines and clear colour areas."
        return out,'2304x1536',p,0,ref+[f'{k}-face.webp']
    if kind=='parts':
        p=f"Make a parts sheet for a 3D artist for the {man} in the pictures. {He} is {W} Plain light grey background, flat even light, orthographic, every item separate with clear empty space around it, nothing overlapping, no text, no labels. Top row, left to right: {his} head straight front, {his} head exact left side, {his} head straight back, all three at the same size with headwear"+('' if f else " and beard if he has one")+f"; then {his} headwear or hair ornament alone. Middle row: the whole weapon or held items lying horizontally in full length, side view; under it the same seen from the edge or from above, thinner. Bottom row: chest armour or main robe front laid out alone; one shoulder guard or sleeve; belt with buckle; one boot or shoe from the side; a square flat tile of the main cloth pattern; a square flat tile of the armour or second fabric pattern; a strip of six plain square colour swatches of {his} main colours. Same colours and details as in the pictures, clean closed outlines, painted in the same ink-and-colour style."
        return out,'2304x1536',p,0,ref+[f'{k}-turn.webp']
    if kind=='mask':
        p="Turn this picture into a flat black and white mask with exactly the same outline, size and position, nothing moved. Pure white: hair ends, beard tips, cape, sashes, ribbons, loose robe skirts and sleeves, tassels, feathers, ink splashes. Pure black: face, head, headwear, neck, hands, armour, belt, legs, boots, the whole weapon and everything held, and the background. Only flat black and flat white areas, no grey, no outlines, no texture."
        p+=f" The background is solid black, not transparent. These things are filled completely solid black, as one plain shape without white parts or white lines inside: the hat, crown or headband with its ornaments, the face, all jewellery, shoes, and everything held, which is: {C[k][8]}."
        return out,'1024x1536',p,0,ref
    if kind=='pose':
        p=f"Make a battle sprite sheet of the {man} in the pictures for a 2D side-view battle game. {He} is {W} Exactly 8 full-length figures of the same {man} in a strict grid of 4 columns and 2 rows, every figure at exactly the same scale, whole body and whole weapon inside its own cell with wide empty space around, nothing overlapping or touching a neighbour. All seen exactly from the side, facing right. Row 1: 1 ready fighting stance; 2 walking, left foot forward; 3 walking, right foot forward; 4 winding up for an attack with {his} own weapon or held item pulled back. Row 2: 5 the attack at its full reach to the right; 6 {his} special skill, dramatic pose with a sweep of ink and gold light around the weapon; 7 hit and thrown back; 8 defeated, down on one knee with head low. In every row the feet stand on the same line. Costume, face, colours and weapon identical in every figure and to the first picture. Isolated on a fully transparent background, no ground, no shadow, no text. Painted in the same ink-and-colour style, long smooth unbroken contour lines, clear readable silhouette at small size."
        return out,'3072x2048',p,1,ref+[f'{k}-turn.webp']
def run(a):
    kind,k=a;out,size,p,T,ins=job(kind,k)
    if os.path.exists(out):return
    for i in ins:
        if not os.path.exists(i):print('missing',i);return
    c=['curl','-sS','-m','290','https://api.openai.com/v1/images/edits','-H','Authorization: Bearer sk-dummy']
    for a,v in dict(model=os.environ.get('M','gpt-image-2.6-flare' if kind=='mask' else 'gpt-image-2.6-sunburst'),size=size,quality='high',output_format='webp',output_compression='95',prompt=p).items():c+=['--form-string',f'{a}={v}']
    if T or kind=='mask':c+=['--form-string','background='+('transparent' if T else 'opaque')]
    for i in ins:c+=['-F',f'image[]=@{i};type=image/webp']
    for n in range(3):
        t=time.time();r=subprocess.run(c,capture_output=True,text=True)
        try:d=json.loads(r.stdout or '{}')
        except Exception:d={'raw':r.stdout[:200]}
        if 'data' in d:
            open(out,'wb').write(base64.b64decode(d['data'][0]['b64_json']));open('usage.txt','a').write(f"{out} {round(time.time()-t)}s {json.dumps(d.get('usage',{}))}\n");print(out,'ok',round(time.time()-t),d.get('usage',{}).get('output_tokens'),flush=True);return
        print(out,str(d)[:300],r.stderr[:150],flush=True);time.sleep(6*(n+1))
if __name__=='__main__':
    kinds=sys.argv[1].split(',');ks=sys.argv[2].split(',') if len(sys.argv)>2 else list(C)
    for kind in kinds:
        with cf.ThreadPoolExecutor(10) as ex:list(ex.map(run,[(kind,k) for k in ks]))
