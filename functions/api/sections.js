// Collects the offered sections (الشعب) that students import, so Jadwal builds up a list of every
// section of the term. Only the course table comes here: course code and name, section number,
// type, hours, status, instructor, days, times and rooms. Never the student: no name, no student
// number, no IP address, no device, no exact time. Each section is kept once (term + course +
// type + number); a later import only refreshes it and moves its last-seen day.
//
// Needs a D1 database bound as DB on the Pages project. Without it the request does nothing.

const MAX_BODY = 256 * 1024;
const MAX_COURSES = 80;
const MAX_SECTIONS = 120;
const MAX_MEETINGS = 12;

const SCHEMA = `CREATE TABLE IF NOT EXISTS sections (
  term TEXT NOT NULL,
  code TEXT NOT NULL,
  type TEXT NOT NULL,
  number TEXT NOT NULL,
  name TEXT NOT NULL,
  hours INTEGER,
  status TEXT NOT NULL,
  instructor TEXT NOT NULL,
  linked_to TEXT,
  meetings TEXT NOT NULL,
  first_seen TEXT NOT NULL,
  last_seen TEXT NOT NULL,
  seen INTEGER NOT NULL DEFAULT 1,
  PRIMARY KEY (term, code, type, number)
)`;

const UPSERT = `INSERT INTO sections (term, code, type, number, name, hours, status, instructor, linked_to, meetings, first_seen, last_seen)
VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10, ?11, ?11)
ON CONFLICT (term, code, type, number) DO UPDATE SET
  name = excluded.name, hours = excluded.hours, status = excluded.status, instructor = excluded.instructor,
  linked_to = excluded.linked_to, meetings = excluded.meetings, last_seen = excluded.last_seen, seen = seen + 1`;

const str = (v, max) => (typeof v === 'string' ? v.replace(/\s+/g, ' ').trim().slice(0, max) : '');
const minute = (v) => Number.isInteger(v) && v >= 0 && v < 24 * 60;

// Keeps only the known fields, each checked. Returns null when the body is not a course table.
export function cleanSections(body) {
  if (!body || typeof body !== 'object') return null;
  const term = str(body.term, 10);
  if (!/^\d{4}-\d$/.test(term) || !Array.isArray(body.courses) || body.courses.length > MAX_COURSES) return null;
  const rows = [];
  for (const c of body.courses) {
    const code = str(c?.code, 20);
    const name = str(c?.name, 150);
    if (!/^[\p{L}\p{N} ._-]{2,20}$/u.test(code) || !name || !Array.isArray(c.sections) || c.sections.length > MAX_SECTIONS) return null;
    const hours = Number.isInteger(c.hours) && c.hours >= 0 && c.hours <= 20 ? c.hours : null;
    for (const s of c.sections) {
      const number = str(s?.number, 10);
      const type = s?.type === 'practical' ? 'practical' : s?.type === 'theory' ? 'theory' : null;
      if (!/^[\p{N}\p{L}-]{1,10}$/u.test(number) || !type || !Array.isArray(s.meetings) || s.meetings.length > MAX_MEETINGS) return null;
      const meetings = [];
      for (const m of s.meetings) {
        if (!m || !Number.isInteger(m.day) || m.day < 1 || m.day > 7 || !minute(m.start) || !minute(m.end) || m.end <= m.start) return null;
        meetings.push({ day: m.day, start: m.start, end: m.end, room: str(m.room, 40) });
      }
      const linked = str(s.linkedTo, 10);
      rows.push({
        code, name, hours, number, type,
        status: s.status === 'open' ? 'open' : 'closed',
        instructor: str(s.instructor, 120),
        linkedTo: type === 'practical' && /^[\p{N}\p{L}-]{1,10}$/u.test(linked) ? linked : null,
        meetings,
      });
    }
  }
  return rows.length ? { term, rows } : null;
}

let ready = null; // the table is made once per worker

export async function onRequestPost({ request, env }) {
  const nothing = new Response(null, { status: 204 });
  if (!env.DB) return nothing;
  // Only the site's own pages send here.
  const origin = request.headers.get('origin');
  if (origin && origin !== new URL(request.url).origin) return new Response(null, { status: 403 });
  const text = await request.text();
  if (text.length > MAX_BODY) return new Response(null, { status: 413 });
  let body;
  try { body = JSON.parse(text); } catch { return new Response(null, { status: 400 }); }
  const clean = cleanSections(body);
  if (!clean) return new Response(null, { status: 400 });
  ready ??= env.DB.prepare(SCHEMA).run().catch((e) => { ready = null; throw e; });
  await ready;
  const day = new Date().toISOString().slice(0, 10);
  const stmt = env.DB.prepare(UPSERT);
  await env.DB.batch(clean.rows.map((r) => stmt.bind(clean.term, r.code, r.type, r.number, r.name, r.hours, r.status,
    r.instructor, r.linkedTo, JSON.stringify(r.meetings), day)));
  return nothing;
}
