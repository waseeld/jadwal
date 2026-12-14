// The owner's numbers dashboard, inside the main site and behind Cloudflare Access:
//   /api/stats            the page (admin/public/index.html, copied to dist/api/stats/ by the build)
//   /api/stats/app.js     its code       /api/stats/app.css   its styles
//   /api/stats/data       the numbers as JSON (?from=YYYY-MM-DD&to=&college=&major=&campus=&term=)
// Every request, the page and its files included, must carry a good Access token for the owner
// (lib/access.js checks it again here, so it stays closed even if the Access application is missing
// or set up wrong). Anything else gets a plain 404. Read only (admin/lib/stats.js): only counts, no
// browser id, student key or anything about one student ever leaves here.
import { accessUser } from '../../../lib/access.js';
import { readFilters, loadStats } from '../../../admin/lib/stats.js';

const CSP = "default-src 'self'; img-src 'self' data:; style-src 'self'; script-src 'self'; connect-src 'self'; font-src 'self'; frame-ancestors 'none'; base-uri 'none'; form-action 'none'";
// The page's three files, as the static assets keep them (dist/api/stats/). Nothing else is served.
const FILES = { '': '/api/stats/', 'app.js': '/api/stats/app.js', 'app.css': '/api/stats/app.css' };

function secure(res) {
  const out = new Response(res.body, res);
  out.headers.set('cache-control', 'no-store');
  out.headers.set('x-robots-tag', 'noindex, nofollow');
  out.headers.set('referrer-policy', 'no-referrer');
  out.headers.set('x-content-type-options', 'nosniff');
  out.headers.set('content-security-policy', CSP);
  return out;
}
const notFound = () => new Response('Not found', { status: 404, headers: { 'cache-control': 'no-store', 'x-robots-tag': 'noindex' } });
const json = (o, status = 200) => secure(new Response(JSON.stringify(o), { status, headers: { 'content-type': 'application/json; charset=utf-8' } }));

export async function onRequest({ request, env, params }) {
  if (request.method !== 'GET' && request.method !== 'HEAD') return notFound();
  if (!(await accessUser(request, env))) return notFound();
  const path = [].concat(params?.path || []).join('/');
  if (path === 'data') {
    if (!env.DB) return json({ error: 'no-db' }, 503);
    try {
      return json(await loadStats(env.DB, readFilters(new URL(request.url).searchParams)));
    } catch (e) {
      console.error('GET /api/stats/data', e); // details to the logs only
      const missing = /no such table/i.test(String(e?.message || e));
      return json({ error: missing ? 'no-tables' : 'unavailable' }, missing ? 503 : 500);
    }
  }
  if (!(path in FILES) || !env.ASSETS) return notFound();
  const res = await env.ASSETS.fetch(new Request(new URL(FILES[path], request.url), { method: request.method }));
  return res.ok ? secure(res) : notFound();
}
