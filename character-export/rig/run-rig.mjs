// Rebinds a static character GLB to the game's skeleton and renders/exports it with the game's clips.
// Serve the repo root first:  python3 -m http.server 8765 --bind 127.0.0.1
// Then:  node character-export/rig/run-rig.mjs --glb ../out/rigtest/LuBu-T3.glb --general 吕布 --out character-export/out/rig-lubu
//   --glb      path to the .glb, relative to rig.html (must be inside the served folder)
//   --general  the game's name for the character (picks the skeleton, proportions and clips)
//   --steps    any of sheet,reel,glb (default all three)
//   --url      base URL of rig.html (default http://127.0.0.1:8765/character-export/rig/rig.html)
// Writes: <out>/sheet.png (12 key poses, game figure left, your model right), <out>/reel.mp4 + reel.gif, <out>/<name>-rigged.glb
import fs from 'fs';
import path from 'path';
import { execFileSync } from 'child_process';
const { chromium } = await import('playwright').catch(() => import('/opt/node22/lib/node_modules/playwright/index.mjs'));

const A = {};
for (let i = 2; i < process.argv.length; i += 2) A[process.argv[i].replace(/^--/, '')] = process.argv[i + 1];
const glb = A.glb || '../out/rigtest/LuBu-T3.glb', general = A.general || '吕布';
const out = path.resolve(A.out || 'character-export/out/rig'), steps = new Set((A.steps || 'sheet,reel,glb').split(','));
const base = A.url || 'http://127.0.0.1:8765/character-export/rig/rig.html';
fs.mkdirSync(out, { recursive: true });
const save = (name, url) => fs.writeFileSync(path.join(out, name), Buffer.from(url.split(',')[1], 'base64'));

const SHEET = [['idle', 0], ['walk', 0.25], ['run', 0.5], ['light1', 0.5], ['heavy', 0.55], ['m_spin', 0.5], ['h_sweep', 0.5], ['f_pierce', 0.5], ['block', 0.5], ['hit', 0.3], ['knockdown', 0.6], ['victory', 0.7]];
const REEL = ['idle', 'walk', 'run', 'light1', 'light2', 'light3', 'heavy', 'm_spin', 'h_sweep', 'f_cleave', 'f_pierce', 'block', 'parry', 'hit', 'knockdown', 'getup', 'victory'];

const b = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
const errs = [];
async function page() {
  const p = await b.newPage({ viewport: { width: 1300, height: 800 } });
  p.on('pageerror', e => errs.push('pageerror: ' + e.message));
  await p.goto(base + '?glb=' + encodeURIComponent(glb) + '&general=' + encodeURIComponent(general), { waitUntil: 'load' });
  await p.waitForFunction(() => window.RIG_READY, null, { timeout: 60000 });
  await p.evaluate(() => RIG.setup());
  return p;
}
try {
  if (steps.has('sheet')) {
    const p = await page();
    const r = await p.evaluate(cells => RIG.sheet({ cols: 4, cells }), SHEET);
    save('sheet.png', r.sheet); console.log('sheet.png');
    await p.close();
  }
  if (steps.has('reel')) {
    const p = await page();
    const r = await p.evaluate(clips => RIG.frames({ side: true, seq: true, fps: 15, scale: 0.6, hold: 4, yaw: -35, clips }), REEL);
    const tmp = fs.mkdtempSync(path.join(out, 'frames-'));
    r.seq.forEach((u, i) => fs.writeFileSync(path.join(tmp, String(i).padStart(4, '0') + '.png'), Buffer.from(u.split(',')[1], 'base64')));
    const inp = path.join(tmp, '%04d.png');
    execFileSync('ffmpeg', ['-y', '-loglevel', 'error', '-framerate', '15', '-i', inp, '-c:v', 'libx264', '-pix_fmt', 'yuv420p', '-crf', '20', '-movflags', '+faststart', path.join(out, 'reel.mp4')]);
    execFileSync('ffmpeg', ['-y', '-loglevel', 'error', '-framerate', '15', '-i', inp, '-vf', 'scale=480:-1:flags=lanczos,split[a][b];[a]palettegen=max_colors=128[p];[b][p]paletteuse=dither=bayer:bayer_scale=4', path.join(out, 'reel.gif')]);
    fs.rmSync(tmp, { recursive: true, force: true });
    console.log('reel.mp4, reel.gif (' + r.seq.length + ' frames)');
    await p.close();
  }
  if (steps.has('glb')) {
    const p = await page();
    const r = await p.evaluate(() => RIG.exportRigged());
    const name = path.basename(glb).replace(/\.glb$/i, '') + '-rigged.glb';
    save(name, r.glb); delete r.glb;
    console.log(name, JSON.stringify(r));
    await p.close();
  }
} finally {
  if (errs.length) console.log('ERRORS\n' + errs.slice(0, 15).join('\n'));
  await b.close();
}
