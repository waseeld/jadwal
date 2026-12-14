// Local preview of the dashboard with MADE-UP data (test/admin-data.js), no Cloudflare needed:
//   node admin/dev.mjs   ->  http://localhost:8788/api/stats
// The page says the numbers are made up. The real site reads Jadwal's D1 database instead.
import { createServer } from 'node:http';
import { readFileSync, existsSync } from 'node:fs';
import { extname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { makeData, load } from '../test/admin-data.js';
import { readFilters, loadStats, dayStart } from './lib/stats.js';

const db = load(makeData());
const DB = {
  prepare: (sql) => { const st = (a = []) => ({ bind: (...x) => st(x), first: async () => db.prepare(sql).get(...a) ?? null, sql, a }); return st(); },
  batch: async (list) => list.map((s) => ({ results: db.prepare(s.sql).all(...s.a), meta: { rows_read: 0 } })),
};
const pub = fileURLToPath(new URL('./public/', import.meta.url));
const site = fileURLToPath(new URL('../public/', import.meta.url));
const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml', '.woff2': 'font/woff2' };
const port = Number(process.env.PORT) || 8788;
// The same addresses as on the site: the page and its files under /api/stats, fonts and icon from public/.
const fileOf = (p) => (/^\/api\/stats\/?$/.test(p) ? pub + 'index.html' : /^\/api\/stats\/app\.(js|css)$/.test(p) ? pub + p.slice(11)
  : /^\/(fonts\/readex-(arabic|latin)\.woff2|icon\.svg)$/.test(p) ? site + p.slice(1) : '');
createServer(async (req, res) => {
  const url = new URL(req.url, 'http://x');
  if (url.pathname === '/api/stats/data') {
    // "Today" is the end of the made-up month, so the default 30 days show it.
    const d = await loadStats(DB, readFilters(url.searchParams, dayStart('2026-12-31') + 12 * 3600e3));
    res.writeHead(200, { 'content-type': 'application/json' });
    return res.end(JSON.stringify({ ...d, sample: true }));
  }
  const file = fileOf(url.pathname);
  if (!file || !existsSync(file)) { res.writeHead(404); return res.end('Not found'); }
  res.writeHead(200, { 'content-type': TYPES[extname(file)] || 'application/octet-stream' });
  res.end(readFileSync(file));
}).listen(port, () => console.log(`admin preview (made-up data): http://localhost:${port}/api/stats?from=2026-12-01&to=2026-12-31`));
