// The dashboard's numbers as JSON: /api/stats?from=YYYY-MM-DD&to=YYYY-MM-DD&college=&major=&campus=&term=
// Behind Access (functions/_middleware.js). Read only (admin/lib/stats.js). Only counts: no browser
// id, student key or anything about one student ever leaves here.
import { readFilters, loadStats } from '../../lib/stats.js';

const json = (o, status = 200) => new Response(JSON.stringify(o), { status, headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' } });

export async function onRequestGet({ request, env }) {
  if (!env.DB) return json({ error: 'no-db' }, 503);
  const filters = readFilters(new URL(request.url).searchParams);
  try {
    return json(await loadStats(env.DB, filters));
  } catch (e) {
    console.error('GET /api/stats', e); // details to the logs only
    const missing = /no such table/i.test(String(e?.message || e));
    return json({ error: missing ? 'no-tables' : 'unavailable' }, missing ? 503 : 500);
  }
}
