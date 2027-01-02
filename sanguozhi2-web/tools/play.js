'use strict';
/* node tools/play.js [folder of the fighting game] [port] : plays the whole game on this computer, with the Four Seas fighting game in the battles.
   The folder is the unzipped FourSeas package (or its public/); without it games/four-seas/ is used. Nothing is copied or changed. Answers this computer only. Stop with Ctrl+C. */
const http = require('http'), fs = require('fs'), path = require('path');
const ROOT = path.join(__dirname, '..'), PRE = '/games/four-seas/', args = process.argv.slice(2), port = +(args.find(a => /^\d+$/.test(a)) || 8130);
let pack = args.find(a => !/^\d+$/.test(a)); pack = pack ? path.resolve(pack) : path.join(ROOT, 'games/four-seas'); if (fs.existsSync(path.join(pack, 'public/engine.js'))) pack = path.join(pack, 'public');
const TYPE = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.json': 'application/json', '.png': 'image/png', '.webp': 'image/webp', '.jpg': 'image/jpeg', '.svg': 'image/svg+xml', '.woff2': 'font/woff2', '.mp3': 'audio/mpeg', '.bank': 'application/octet-stream' };
http.createServer((q, r) => {
  const no = c => { r.writeHead(c); r.end(); }; if (q.method !== 'GET' && q.method !== 'HEAD') return no(405);
  let u; try { u = decodeURIComponent(q.url.split('?')[0]); } catch (e) { return no(400); } if (u.endsWith('/')) u += 'index.html'; if (u.includes('\0') || u.split('/').some(p => p.startsWith('.'))) return no(404);
  const own = u.startsWith(PRE), base = own ? pack : ROOT, f = path.join(base, own ? u.slice(PRE.length) : u), type = TYPE[path.extname(f).toLowerCase()]; if (!f.startsWith(base + path.sep) || !type) return no(404);
  fs.stat(f, (e, s) => {
    if (e || !s.isFile()) return no(404); const tag = `"${s.size}-${Math.round(s.mtimeMs)}"`; if (q.headers['if-none-match'] === tag) return no(304);
    r.writeHead(200, { 'Content-Type': type, 'Content-Length': s.size, ETag: tag, 'Cache-Control': 'no-cache' }); if (q.method === 'HEAD') return r.end(); const d = fs.createReadStream(f); d.on('error', () => r.destroy()); r.on('close', () => d.destroy()); d.pipe(r);
  });
}).listen(port, '127.0.0.1', () => { console.log('Open http://127.0.0.1:' + port + '/'); console.log(fs.existsSync(path.join(pack, 'engine.js')) ? 'Fighting game: ' + pack : 'No fighting game in ' + pack + ': the built-in duel is used.'); });
