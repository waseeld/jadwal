// The newest sections we hold for some courses: /api/latest?term=1448-2&codes=فقه 3111,قرأ 3002
// Used by the site to bring a student's saved courses up to date (times, rooms, instructors,
// open/closed) when another student imported them more recently. Only the offered sections
// (the same data students import); nothing about any student.
const MAX_CODES = 80;

export async function onRequestGet({ request, env }) {
  const json = (o, status = 200) => new Response(JSON.stringify(o), { status, headers: { 'content-type': 'application/json', 'cache-control': 'public, max-age=60' } });
  if (!env.DB) return json({ courses: [] });
  const url = new URL(request.url);
  const term = url.searchParams.get('term') || '';
  const codes = [...new Set((url.searchParams.get('codes') || '').split(',').map((c) => c.trim()).filter((c) => c && c.length <= 20))];
  if (!/^\d{4}-\d$/.test(term) || !codes.length || codes.length > MAX_CODES) return json({ error: 'bad request' }, 400);
  const marks = codes.map((_, i) => `?${i + 2}`).join(', ');
  let rows;
  try {
    ({ results: rows = [] } = await env.DB.prepare(`SELECT code, name, hours, type, number, status, instructor, linked_to, meetings, last_seen
      FROM sections WHERE term = ?1 AND code IN (${marks}) ORDER BY code, type, number`).bind(term, ...codes).all());
  } catch { return json({ courses: [] }); } // no table yet
  const byCode = new Map();
  for (const r of rows) {
    if (!byCode.has(r.code)) byCode.set(r.code, { code: r.code, name: r.name, hours: r.hours, updated: r.last_seen, sections: [] });
    const c = byCode.get(r.code);
    if (r.last_seen > c.updated) c.updated = r.last_seen;
    const meetings = JSON.parse(r.meetings);
    c.sections.push({ number: r.number, type: r.type, status: r.status, instructor: r.instructor, meetings, unknownTime: meetings.length === 0, linkedTo: r.linked_to });
  }
  return json({ term, courses: [...byCode.values()] });
}
