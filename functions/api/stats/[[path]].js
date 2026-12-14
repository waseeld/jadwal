// The owner's numbers dashboard, inside the main site and behind Cloudflare Access:
//   /api/stats            the page (admin/public/index.html, inside lib/admin-files.js, made by the build)
//   /api/stats/app.js     its code       /api/stats/app.css   its styles
//   /api/stats/data       the numbers as JSON (?from=YYYY-MM-DD&to=&college=&major=&campus=&term=)
//   /api/stats/feedback   GET: the students' feedback (?status=new|done|replied); POST { id, reply?, status? }:
//                         the owner's reply (shown to the sending browser on its next visit) or mark done.
//                         POST only from this page itself (Origin and JSON checked, so no other site can post).
//   /api/stats/feedback.js and feedback.css  the feedback part of the page
// Every request, the page and its files included, must carry a good Access token for the owner
// (lib/access.js checks it again here, so it stays closed even if the Access application is missing
// or set up wrong). Anything else gets a plain 404. Read only (admin/lib/stats.js): only counts, no
// browser id, student key or anything about one student ever leaves here.
import { accessUser } from '../../../lib/access.js';
import { readFilters, loadStats } from '../../../admin/lib/stats.js';
import { FILES } from '../../../lib/admin-files.js';
import { listFeedback, checkUpdate, updateFeedback } from '../../../lib/feedback.js';

const CSP = "default-src 'self'; img-src 'self' data:; style-src 'self'; script-src 'self'; connect-src 'self'; font-src 'self'; frame-ancestors 'none'; base-uri 'none'; form-action 'none'";
// The page's three files. Nothing else is served.
const NAMES = { '': 'index.html', 'app.js': 'app.js', 'app.css': 'app.css', 'feedback.js': 'feedback.js', 'feedback.css': 'feedback.css' };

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

async function feedback(request, env) {
  if (!env.DB) return json({ error: 'no-db' }, 503);
  try {
    if (request.method === 'GET') return json(await listFeedback(env.DB, { status: new URL(request.url).searchParams.get('status') || '' }));
    const origin = request.headers.get('origin');
    if (!origin || origin !== new URL(request.url).origin) return json({ error: 'origin' }, 403);
    if (!/^application\/json\b/i.test(request.headers.get('content-type') || '')) return json({ error: 'type' }, 415);
    const text = await request.text();
    if (text.length > 8 * 1024) return json({ error: 'size' }, 413);
    let body;
    try { body = JSON.parse(text); } catch { return json({ error: 'json' }, 400); }
    const u = checkUpdate(body);
    if (!u) return json({ error: 'invalid' }, 400);
    if (!(await updateFeedback(env.DB, u))) return json({ error: 'missing' }, 404);
    return json({ ok: true });
  } catch (e) {
    console.error('/api/stats/feedback', e);
    return json({ error: 'unavailable' }, 500);
  }
}

export async function onRequest({ request, env, params }) {
  const path = [].concat(params?.path || []).join('/');
  const write = request.method === 'POST' && path === 'feedback';
  if (request.method !== 'GET' && request.method !== 'HEAD' && !write) return notFound();
  if (!(await accessUser(request, env))) return notFound();
  if (path === 'feedback') return feedback(request, env);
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
  if (!Object.hasOwn(NAMES, path)) return notFound();
  const f = FILES[NAMES[path]];
  return secure(new Response(request.method === 'HEAD' ? null : f.body, { headers: { 'content-type': f.type } }));
}
