// Character reference export driver.
//   node run-export.mjs [--from 1] [--to N] [--out out/characters] [--no-glb] [--url http://127.0.0.1:8765/character-export/export.html]
// Serve the repository root first (ES modules need http):  python3 -m http.server 8765 --bind 127.0.0.1   (from the repo root)
const { chromium } = await import('playwright').catch(() => import('/opt/node22/lib/node_modules/playwright/index.mjs'));   // npm i playwright
import fs from 'fs';
import path from 'path';

const arg = (k, d) => { const i = process.argv.indexOf('--' + k); return i > 0 ? process.argv[i + 1] : d; };
const flag = k => process.argv.includes('--' + k);
const URL = arg('url', 'http://127.0.0.1:8765/character-export/export.html');
const OUT = path.resolve(arg('out', 'out/characters'));
const FROM = +arg('from', 1);
const BATCH = +arg('batch', 40);           // reload the page every BATCH characters (keeps GPU / heap memory flat)
const args = ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'];

fs.mkdirSync(OUT, { recursive: true });
const browser = await chromium.launch({ args });
let page = null, errs = [];
async function open() {
  if (page) await page.close();
  page = await browser.newPage({ viewport: { width: 900, height: 900 } });
  errs = [];
  page.on('pageerror', e => errs.push('PAGEERROR ' + e.message));
  page.on('console', m => { if (m.type() === 'error') errs.push('ERR ' + m.text().slice(0, 240)); });
  await page.goto(URL);
  await page.waitForFunction(() => window.__exportReady && window.CE, null, { timeout: 120000 });
}
await open();
const list = await page.evaluate(() => CE.list());
const TO = Math.min(+arg('to', list.length), list.length);
fs.writeFileSync(path.join(OUT, '..', 'roster.json'), JSON.stringify(list, null, 1));
console.log('characters:', list.length, 'exporting', FROM, '→', TO);
const t0 = Date.now();
let done = 0;
for (let id = FROM; id <= TO; id++) {
  if (done > 0 && done % BATCH === 0) await open();
  const slug = String(id).padStart(4, '0') + '_' + list[id - 1].name;
  const dir = path.join(OUT, slug);
  if (fs.existsSync(path.join(dir, 'character.json')) && !flag('force')) { done++; continue; }
  let r;
  try {
    r = await page.evaluate(([id, glb]) => CE.exportOne(id, { glb }), [id, !flag('no-glb')]);
  } catch (e) {
    console.log('FAIL', slug, String(e).slice(0, 300));
    await open();
    continue;
  }
  fs.mkdirSync(dir, { recursive: true });
  for (const [name, v] of Object.entries(r.files)) {
    if (!v) continue;
    const buf = v.startsWith('data:') ? Buffer.from(v.slice(v.indexOf(',') + 1), 'base64') : Buffer.from(v, 'base64');
    fs.writeFileSync(path.join(dir, name), buf);
  }
  fs.writeFileSync(path.join(dir, 'character.json'), JSON.stringify(r.data, null, 1));
  done++;
  if (done % 10 === 0 || id === TO) console.log(`${id}/${TO}  ${slug}  ${((Date.now() - t0) / done / 1000).toFixed(2)} s each`);
  if (errs.length) { console.log('  page errors:', errs.slice(0, 3).join(' | ')); errs = []; }
}
await browser.close();
console.log('done', done, 'in', ((Date.now() - t0) / 1000).toFixed(0), 's');
