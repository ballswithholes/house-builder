#!/usr/bin/env python3
"""python3 tools/shrink-fourseas.py <FourSeas folder> <new folder> [quality]   (needs Pillow)
Makes a smaller copy of the fighting game for games/four-seas/: every PNG picture becomes WebP inside, under its old name, so the game's own code
finds them (browsers look at the content of a picture, not at its name). Outlines (alpha) stay exact. The original is only read.
One line of game.html changes: a duel paints the small portraits of its two fighters, not of all hundred, which was most of the waiting.
Run again after an interruption: finished pictures are kept."""
import os, shutil, sys
from multiprocessing import Pool
from PIL import Image

LOOP = "const s=River.pool[id], stage=canvas(1700,1800),ctx=stage.getContext('2d');"
PAIR = "{const q=new URLSearchParams(location.search);if(q.get('duel')==='1'&&![+q.get('fighter'),+q.get('opponent')].includes(id)){avatars.push(null);continue}}"


def one(job):
    src, dst, q = job
    if os.path.exists(dst):
        return os.path.getsize(src), os.path.getsize(dst)
    os.makedirs(os.path.dirname(dst), exist_ok=True)
    tmp = dst + '.part'
    if src.endswith('.png'):
        im = Image.open(src)
        size = im.size
        im = im.convert('RGBA' if im.mode in ('RGBA', 'LA', 'PA') or 'transparency' in im.info else 'RGB')
        im.save(tmp, 'WEBP', quality=q, alpha_quality=100, method=4)
        assert Image.open(tmp).size == size, src
        if os.path.getsize(tmp) >= os.path.getsize(src):
            shutil.copyfile(src, tmp)
    elif os.path.basename(src) == 'game.html':
        with open(src, encoding='utf-8', newline='') as f:
            html = f.read()
        if html.count(LOOP) != 1:
            sys.stderr.write('another version of game.html: copied as it is, duels start slowly\n')
            shutil.copyfile(src, tmp)
        else:
            with open(tmp, 'w', encoding='utf-8', newline='') as f:
                f.write(html.replace(LOOP, PAIR + LOOP))
    else:
        shutil.copyfile(src, tmp)
    os.replace(tmp, dst)
    return os.path.getsize(src), os.path.getsize(dst)


if __name__ == '__main__':
    if len(sys.argv) < 3:
        sys.exit(__doc__)
    pack, out, q = os.path.abspath(sys.argv[1]), os.path.abspath(sys.argv[2]), int(sys.argv[3]) if len(sys.argv) > 3 else 90
    pub = os.path.join(pack, 'public')
    if not os.path.exists(os.path.join(pub, 'engine.js')) or (out + os.sep).startswith(pack + os.sep):
        sys.exit('first the unzipped FourSeas folder, then a new folder outside it')
    jobs = []
    for root, rel in ((pub, ''), (os.path.join(pack, 'notices'), 'notices')):
        for d, _, names in os.walk(root):
            jobs += [(os.path.join(d, n), os.path.join(out, rel, os.path.relpath(os.path.join(d, n), root)), q) for n in names if not n.startswith('.')]
    with Pool() as p:
        r = p.map(one, jobs, 4)
    print(f'{len(jobs)} files, {sum(a for a, _ in r) / 1e6:.0f} MB -> {sum(b for _, b in r) / 1e6:.0f} MB')
