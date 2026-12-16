// 字体覆盖检查：游戏里出现的字（js/*.js、index.html）是否都在本地字体里（fonts/*.woff2）。
// 用法：node tests/fonts.js   —— 缺字时重跑 python3 tools/fonts-build.py <字体源目录>
// 读 WOFF2：表目录 + 一段 brotli 压缩流；cmap 表不做变换，直接按格式 4 / 12 读出码位。
'use strict';
const fs = require('fs'), path = require('path'), zlib = require('zlib');
const ROOT = path.join(__dirname, '..');
let fails = 0, checks = 0;
const ok = (c, msg) => { checks++; if (!c) { fails++; console.log('  FAIL ' + msg); } };

const TAGS = ['cmap', 'head', 'hhea', 'hmtx', 'maxp', 'name', 'OS/2', 'post', 'cvt ', 'fpgm', 'glyf', 'loca', 'prep', 'CFF ', 'VORG', 'EBDT', 'EBLC', 'gasp', 'hdmx', 'kern', 'LTSH', 'PCLT', 'VDMX', 'vhea', 'vmtx', 'BASE', 'GDEF', 'GPOS', 'GSUB', 'EBSC', 'JSTF', 'MATH', 'CBDT', 'CBLC', 'COLR', 'CPAL', 'SVG ', 'sbix', 'acnt', 'avar', 'bdat', 'bloc', 'bsln', 'cvar', 'fdsc', 'feat', 'fmtx', 'fvar', 'gvar', 'hsty', 'just', 'lcar', 'mort', 'morx', 'opbd', 'prop', 'trak', 'Zapf', 'Silf', 'Glat', 'Gloc', 'Feat', 'Sill'];

function woff2Cmap(file) {
  const b = fs.readFileSync(file);
  if (b.toString('latin1', 0, 4) !== 'wOF2') throw new Error('not woff2: ' + file);
  const numTables = b.readUInt16BE(12), compLen = b.readUInt32BE(20);
  let p = 48;
  const base128 = () => { let v = 0; for (let i = 0; i < 5; i++) { const x = b[p++]; v = v * 128 + (x & 127); if (!(x & 128)) return v; } throw new Error('bad UIntBase128'); };
  const dir = [];
  for (let i = 0; i < numTables; i++) {
    const flags = b[p++];
    let tag = TAGS[flags & 63];
    if ((flags & 63) === 63) { tag = b.toString('latin1', p, p + 4); p += 4; }
    const ver = flags >> 6, orig = base128();
    const transformed = (tag === 'glyf' || tag === 'loca') ? ver === 0 : ver !== 0;
    const len = transformed ? base128() : orig;
    dir.push({ tag, len });
  }
  const data = zlib.brotliDecompressSync(b.subarray(p, p + compLen));
  let off = 0, cmapAt = -1;
  for (const t of dir) { if (t.tag === 'cmap') cmapAt = off; off += t.len; }
  if (cmapAt < 0) throw new Error('no cmap: ' + file);
  const d = data.subarray(cmapAt);
  const n = d.readUInt16BE(2);
  let best = null;
  for (let i = 0; i < n; i++) {
    const pid = d.readUInt16BE(4 + i * 8), eid = d.readUInt16BE(6 + i * 8), o = d.readUInt32BE(8 + i * 8), fmt = d.readUInt16BE(o);
    const rank = (pid === 3 && eid === 10 && fmt === 12) ? 3 : (pid === 0 && fmt === 12) ? 2 : (pid === 3 && eid === 1 && fmt === 4) ? 1 : (pid === 0 && fmt === 4) ? 0.5 : 0;
    if (rank && (!best || rank > best.rank)) best = { rank, o, fmt };
  }
  if (!best) throw new Error('no unicode cmap: ' + file);
  const set = new Set(), o = best.o;
  if (best.fmt === 12) {
    const groups = d.readUInt32BE(o + 12);
    for (let g = 0; g < groups; g++) { const s = d.readUInt32BE(o + 16 + g * 12), e = d.readUInt32BE(o + 20 + g * 12), gid = d.readUInt32BE(o + 24 + g * 12); for (let c = s; c <= e; c++) if (gid + c - s) set.add(c); }
  } else {
    const seg = d.readUInt16BE(o + 6) / 2, end = o + 14, start = end + seg * 2 + 2, delta = start + seg * 2, ro = delta + seg * 2;
    for (let i = 0; i < seg; i++) {
      const e = d.readUInt16BE(end + i * 2), s = d.readUInt16BE(start + i * 2), dl = d.readInt16BE(delta + i * 2), r = d.readUInt16BE(ro + i * 2);
      for (let c = s; c <= e && c !== 0xffff; c++) {
        let gid;
        if (!r) gid = (c + dl) & 0xffff;
        else { const at = ro + i * 2 + r + (c - s) * 2; gid = d.readUInt16BE(at); if (gid) gid = (gid + dl) & 0xffff; }
        if (gid) set.add(c);
      }
    }
  }
  return set;
}

// 游戏用到的字
const used = new Set();
const files = fs.readdirSync(path.join(ROOT, 'js')).filter(f => f.endsWith('.js')).map(f => path.join(ROOT, 'js', f));
files.push(path.join(ROOT, 'index.html'));
for (const f of files) for (const ch of fs.readFileSync(f, 'utf8')) { const c = ch.codePointAt(0); if (c > 0x7e) used.add(c); }
const isCjk = c => (c >= 0x3400 && c <= 0x9fff) || (c >= 0xf900 && c <= 0xfaff) || (c >= 0x3000 && c <= 0x303f) || (c >= 0xff01 && c <= 0xff5e);
const cjk = [...used].filter(isCjk);
const show = arr => arr.slice(0, 40).map(c => String.fromCodePoint(c)).join('') + (arr.length > 40 ? ' …（共 ' + arr.length + ' 个）' : '');

console.log('== 字表：游戏里出现 ' + used.size + ' 个非 ASCII 字符，其中汉字与全角标点 ' + cjk.length + ' 个');
const F = n => path.join(ROOT, 'fonts', n);
for (const n of ['sg-kai.woff2', 'sg-kai-md.woff2', 'sg-brush.woff2', 'sg-garamond.woff2', 'sg-garamond-it.woff2']) ok(fs.existsSync(F(n)), 'fonts/' + n + ' 不存在');
if (fails) { console.log('FAILURES: ' + fails); process.exitCode = 1; return; }

console.log('== 正文字体（文楷 常规 / 中粗）覆盖全部汉字');
for (const n of ['sg-kai.woff2', 'sg-kai-md.woff2']) {
  const set = woff2Cmap(F(n));
  const miss = cjk.filter(c => !set.has(c));
  ok(miss.length === 0, n + ' 缺 ' + miss.length + ' 字：' + show(miss) + ' —— 重跑 tools/fonts-build.py');
  console.log('  ' + n + '：' + set.size + ' 个码位，缺 ' + miss.length);
}
console.log('== 标题字体（毛笔楷书）：缺的字由文楷补（只报告，不算失败）');
{
  const set = woff2Cmap(F('sg-brush.woff2'));
  const miss = cjk.filter(c => !set.has(c));
  ok(set.size > 3000, 'sg-brush.woff2 码位太少（' + set.size + '）');
  console.log('  sg-brush.woff2：' + set.size + ' 个码位；原字体没有的字 ' + miss.length + ' 个（多为繁体与生僻字）');
}
console.log('== 拉丁字体（Garamond）覆盖 ASCII 与常用西文');
for (const n of ['sg-garamond.woff2', 'sg-garamond-it.woff2']) {
  const set = woff2Cmap(F(n));
  const need = []; for (let c = 0x20; c <= 0x7e; c++) need.push(c);
  for (const c of [0xe9, 0xe8, 0xfc, 0xf6, 0xe4, 0xe7, 0xf1, 0x2013, 0x2018, 0x2019]) need.push(c);
  const miss = need.filter(c => !set.has(c));
  ok(miss.length === 0, n + ' 缺 ' + show(miss));
}
console.log('== 样式与脚本接线');
{
  const css = fs.readFileSync(path.join(ROOT, 'css', 'fonts.css'), 'utf8');
  for (const n of ['sg-brush', 'sg-kai', 'sg-kai-md', 'sg-garamond', 'sg-garamond-it']) ok(css.includes('../fonts/' + n + '.woff2'), 'css/fonts.css 没有引用 ' + n);
  const html = fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8');
  const at = f => html.indexOf('href="' + f + '"');
  const iF = at('css/fonts.css'), iS = at('css/style.css'), iV = at('css/ui-v6.css');
  ok(iF > 0 && iS > iF && iV > iS, 'index.html 的样式顺序应为 fonts.css → style.css → ui-v6.css');
  const style = fs.readFileSync(path.join(ROOT, 'css', 'style.css'), 'utf8');
  ok(/--f-body:\s*"SG Latin",\s*"SG Kai"/.test(style), '--f-body 应以 "SG Latin", "SG Kai" 开头');
  ok(/--f-brush:\s*"SG Brush"/.test(style), '缺少 --f-brush');
  for (const lic of ['MaShanZheng-OFL.txt', 'LXGWWenKai-OFL.txt', 'EBGaramond-OFL.txt']) ok(fs.existsSync(path.join(ROOT, 'fonts', 'licenses', lic)), '缺少许可 fonts/licenses/' + lic);
  // 系统楷体不再单独出现在字体栈的最前面（都应先列本地字体）
  const offenders = [];
  for (const f of files) { const src = fs.readFileSync(f, 'utf8'); for (const m of src.matchAll(/font(?:-family)?\s*[:=]\s*['"`]?[^;'"`\n]{0,40}?["']?(STKaiti|PingFang SC)/g)) { const pre = src.slice(Math.max(0, m.index - 60), m.index + m[0].length); if (!/SG (Kai|Brush|Latin)|SG\.Fonts|--f-|--sg-font/.test(pre)) offenders.push(path.basename(f) + ': ' + m[0].slice(0, 60)); } }
  ok(offenders.length === 0, '字体栈没有先列本地字体：' + offenders.slice(0, 5).join(' ; '));
}
console.log(checks + ' checks');
if (fails) { console.log('FAILURES: ' + fails); process.exitCode = 1; } else console.log('ALL OK');
