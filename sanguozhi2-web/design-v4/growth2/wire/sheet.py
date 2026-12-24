# Makes wire/icons.webp + icons.json (cells of art/icons.webp) and wire/faces.webp. Needs Pillow.
import json, os
from PIL import Image
H = os.path.dirname(os.path.abspath(__file__)); A = H + '/../../../art/'; im = Image.open(A + 'icons.webp').convert('RGBA'); C = 80; N = 10
S = {'farm':0,'smith':2,'house':3,'recruit':4,'train':5,'officer':7,'cart':9,'envoy':10,'pact':11,'sword':14,'treasure':15,'scale':16,'food':17,'gold':18,'market':20,'office':21,'medicine':22,'calendar':24,'phoenix':25,'build':26,'camel':27,'map':28,'gift':29,'cups':30,'jewel':31,'arrow':33,'treaty':34,'city':43,'troops':44,'star':50,'armour':58,'horse':60,'book':61,'bow':62,'wall':67,'spy':69,'orb':70,'horn':72,'lock':75,'port':88,'spear':93,'letters':95,'bandit':90,'temple':104,'road':8,'cloth':107,'metal':108,'order':49,'lantern':66,'seal':19,'scroll':36,'wave':82,'tools':73}
E = {'xbow': 'it/b10.webp', 'shield': 'it/b3.webp'}; n = len(S) + len(E); o = Image.new('RGBA', (N * C, -(-n // N) * C)); pos = {}
for i, (k, v) in enumerate(S.items()): o.paste(im.crop((v % 10 * 160, v // 10 * 160, v % 10 * 160 + 160, v // 10 * 160 + 160)).resize((C, C), Image.LANCZOS), (i % N * C, i // N * C)); pos[k] = i
for i, (k, f) in enumerate(E.items(), len(S)): t = Image.open(A + f).convert('RGBA'); t.thumbnail((C - 6, C - 6), Image.LANCZOS); o.paste(t, (i % N * C + (C - t.width) // 2, i // N * C + (C - t.height) // 2)); pos[k] = i
o.save(H + '/icons.webp', quality=78, method=6); json.dump(pos, open(H + '/icons.json', 'w')); f = Image.new('RGB', (88 * 8, 88))
for i, k in enumerate(['liubei', 'mizhu', 'sunqian', 'jianyong', 'guanyu', 'zhangfei', 'zhaoyun', 'liuba']): f.paste(Image.open(A + f'ch/{k}-s.webp').convert('RGB').resize((88, 88), Image.LANCZOS), (i * 88, 0))
f.save(H + '/faces.webp', quality=75); print(o.size, n)
