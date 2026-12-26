// node run.js <driver port> <folder> [base|great]: photographs the marching figures (studio.js) through the browser driver
const fs = require('fs'), path = require('path'), http = require('http'), [,, PORT, DIR, SET, ONLY] = process.argv; fs.mkdirSync(DIR, { recursive: true });
const UP = { horse: 1.4, ram: 1.35, huangzhong: 0.9, zhugeliang: 0.9, dianwei: 0.9 };   // how high above the ground the middle of the picture is (pack.py knows the same)
const man = (m, k, v, p, o) => Object.assign({ m, k, v, p }, o), W = ['cloth', 'team'];
const base = { horse: { men: [man('guanyu', 1, 1.9)] }, spear: { men: [man('zhangfei', 1, 1.3)] }, shield: { men: [man('liubei', 1, 1.3)] }, bow: { men: [man('huangzhong', 1, 1.3)] },
  ram: { ram: 1, px: 60, men: [[1.24, 1.7, 0], [-1.24, 1.5, 0.4], [1.24, 0.1, 0.6], [-1.24, -0.2, 0.2], [1.24, -1.5, 0.3], [-1.24, -1.7, 0.8]].map(([x, z, h]) => man('crew', 1, 1.1, [x, z], { ph: h, key: 'c' })) },
  cart: { cart: -1.75, px: 60, men: [man('guanyu', 1, 1.5, [0, 1.55], { horse: 1 }), man('crew', 1, 1.2, [1.05, 2.0], { key: 'c' })] } };
const great = {}; for (const id of (process.env.WHO || '').split(',').filter(Boolean)) great[id] = { men: [man(id, 0, 1.9, undefined, { dye: ['team'] })] };
const L = Object.entries(SET === 'great' ? great : base).filter(([k]) => !ONLY || ONLY.split(',').includes(k)), F = SET === 'great' ? 6 : 8;
const lib = `const fs=process.getBuiltinModule('fs');await page.goto('file://${path.resolve(__dirname, '../battle4')}/index.html?shot=1&lang=en&scene=storm');await page.waitForFunction('window.READY',null,{timeout:45000});await page.evaluate(w=>{G.manual=1;window.MARCH_WHO=w},${JSON.stringify(Object.keys(great))});await page.evaluate(${JSON.stringify(fs.readFileSync(path.join(__dirname, 'studio.js'), 'utf8'))});
for(const [k,I] of ${JSON.stringify(L.map(([k, I]) => [k, Object.assign({ up: UP[k] || (SET === 'great' ? 1.5 : 0.9) }, I)]))})for(const t of [0,1]){try{const u=await page.evaluate(([I,t,F])=>marchSheet(I,t,F),[I,t,${F}]);fs.writeFileSync('${path.resolve(DIR)}/'+k+'.'+t+'.webp',Buffer.from(u.split(',')[1],'base64'))}catch(e){log(k+' '+String(e).slice(0,300))}}log('done ${L.length}')`;
const r = http.request({ host: '127.0.0.1', port: PORT, method: 'POST' }, s => s.on('data', d => process.stdout.write(d))); r.end(lib);
