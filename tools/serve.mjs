// A small local server for trying the built site (dist/) on this computer, close to how
// Cloudflare Pages serves it: the headers in _headers, video parts, and the page for unknown paths.
// Usage: npm start   (or: node tools/serve.mjs [port] [folder])   then open http://localhost:3000
import http from 'node:http';
import { createReadStream, existsSync, readFileSync, statSync } from 'node:fs';
import { extname, join, normalize } from 'node:path';
import { fileURLToPath } from 'node:url';

const PORT = Number(process.argv[2] || process.env.PORT || 3000);
const DIST = process.argv[3] || fileURLToPath(new URL('../dist/', import.meta.url));
const TYPES = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8',
  '.json': 'application/json', '.svg': 'image/svg+xml', '.png': 'image/png', '.txt': 'text/plain; charset=utf-8',
  '.woff2': 'font/woff2', '.mp4': 'video/mp4', '.webm': 'video/webm',
};
if (!existsSync(join(DIST, 'index.html'))) { console.error('No dist/ yet: run npm run build first.'); process.exit(1); }

// _headers: "/path" lines, each followed by indented "Name: value" lines.
const rules = [];
for (const line of readFileSync(join(DIST, '_headers'), 'utf8').split('\n')) {
  if (!line.trim() || line.trim().startsWith('#')) continue;
  if (!/^\s/.test(line)) rules.push({ re: new RegExp('^' + line.trim().replace(/[.]/g, '\\.').replace(/\*/g, '.*') + '$'), headers: {} });
  else if (rules.length) { const i = line.indexOf(':'); rules.at(-1).headers[line.slice(0, i).trim().toLowerCase()] = line.slice(i + 1).trim(); }
}
const headersFor = (path) => Object.assign({ 'cache-control': 'no-cache' }, ...rules.filter((r) => r.re.test(path)).map((r) => r.headers));

http.createServer((req, res) => {
  const url = new URL(req.url, 'http://x');
  let path = normalize(decodeURIComponent(url.pathname)).replace(/\\/g, '/');
  if (path.includes('..') || path === '/_headers') { res.writeHead(404); return res.end(); }
  let file = join(DIST, path);
  if (!existsSync(file) || statSync(file).isDirectory()) { file = join(DIST, 'index.html'); path = '/index.html'; }
  const st = statSync(file);
  const head = { ...headersFor(path), 'content-type': TYPES[extname(file)] || 'application/octet-stream', 'accept-ranges': 'bytes' };
  const range = /^bytes=(\d*)-(\d*)$/.exec(req.headers.range || '');
  if (range) {
    let a = range[1] === '' ? st.size - Number(range[2]) : Number(range[1]);
    let b = range[1] !== '' && range[2] !== '' ? Number(range[2]) : st.size - 1;
    a = Math.max(0, a); b = Math.min(b, st.size - 1);
    if (a > b) { res.writeHead(416, { 'content-range': `bytes */${st.size}` }); return res.end(); }
    res.writeHead(206, { ...head, 'content-range': `bytes ${a}-${b}/${st.size}`, 'content-length': b - a + 1 });
    return createReadStream(file, { start: a, end: b }).pipe(res);
  }
  res.writeHead(200, { ...head, 'content-length': st.size });
  if (req.method === 'HEAD') return res.end();
  createReadStream(file).pipe(res);
}).listen(PORT, '0.0.0.0', () => console.log(`Jadwal (built site) on http://localhost:${PORT}`));
