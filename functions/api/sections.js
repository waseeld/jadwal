// Collects the offered sections (الشعب) that students import, so Jadwal builds up a list of every
// section of the term. Only the course table comes here: course code and name, section number,
// type, hours, status, instructor, days, times and rooms. Never the student: no name, no student
// number, no IP address. The sections table keeps no browser id and no exact time; the browser's
// random id (track.js) only gets the college and major told from the courses (devices table).
//
// Kept per course (term + course code). A course's sections change for everyone only when enough
// different students (QUORUM, the student key or else the browser id) sent the very same new
// version (Ismail, 2026-12-13). Until then the shown version stays; nothing is deleted: every version
// sent is kept in section_versions, with the day it was shown and the day it was replaced.
// - the same sections as shown: only the last-seen day changes (at most one write a day);
// - a different version: one vote for it; at QUORUM votes it replaces the shown one.
//
// Writes need a Turnstile pass and stay under the rate limits (lib/guard.js). Anything refused or
// failed here only means the import is not saved; the student's own schedule never waits on it.
//
// Needs a D1 database bound as DB on the Pages project. Without it the request does nothing.

import { guessMajor } from '../../lib/guess-major.js';
import { withTables, dayOf, ANON_RE } from '../../lib/db.js';
import { allowed, passOk } from '../../lib/guard.js';

const MAX_BODY = 256 * 1024;
const MAX_COURSES = 80;
const MAX_SECTIONS = 120; // per course
export const MAX_TOTAL_SECTIONS = 300; // per request
const MAX_MEETINGS = 40; // as public/engine/clean.js (English has 15 a week)
// How many different students must send the same version before it is shown (2 or more; the
// SECTIONS_QUORUM variable on Cloudflare can raise it).
export const quorum = (env) => Math.max(2, Math.min(10, Number.parseInt(env?.SECTIONS_QUORUM, 10) || 2));

const INSERT = `INSERT INTO sections (term, code, type, number, name, hours, status, instructor, linked_to, meetings, first_seen, last_seen)
VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10, ?11, ?11)`;
const DELETE = 'DELETE FROM sections WHERE term = ?1 AND code = ?2';
// Once a day at most (a write only when the day changed): `seen` counts the days it was seen.
const SEEN = 'UPDATE sections SET last_seen = ?3, seen = seen + 1 WHERE term = ?1 AND code = ?2 AND last_seen < ?3';
const VERSION = `INSERT INTO section_versions (term, code, fp, rows, first_seen, accepted) VALUES (?1, ?2, ?3, ?4, ?5, ?6)
ON CONFLICT (term, code, fp) DO NOTHING`;
const VOTE = 'INSERT INTO section_votes (term, code, fp, voter, day) VALUES (?1, ?2, ?3, ?4, ?5) ON CONFLICT DO NOTHING';

// How many students used Jadwal, per term, college, major and day. Counts only: no row is ever
// about one student. The browser asks to be counted once per term (count: true).

// Counted once per browser and term: only when this browser has no courses kept for the term yet.
const COUNT = `INSERT INTO usage (term, college, major, day, students)
SELECT ?1, ?2, ?3, ?4, 1 WHERE NOT EXISTS (SELECT 1 FROM device_courses WHERE anon = ?5 AND term = ?1)
ON CONFLICT (term, college, major, day) DO UPDATE SET students = students + 1`;

const DEVICE = `INSERT INTO devices (anon, college, major, first_seen, last_seen, campus, source, student) VALUES (?1, ?2, ?3, ?4, ?4, ?5, ?6, ?7)
ON CONFLICT (anon) DO UPDATE SET college = excluded.college, major = excluded.major, last_seen = excluded.last_seen,
  campus = excluded.campus, source = excluded.source, imports = imports + 1,
  student = CASE WHEN excluded.student != '' THEN excluded.student ELSE student END`;

// The student key: the browser sends a SHA-256 of the student number (never the number); here it
// is hashed again with STUDENT_SECRET, a Cloudflare secret, so the stored key cannot be turned back
// into a number by trying every number. Without the secret no key is kept.
export async function studentKey(sk, secret) {
  if (!secret || typeof sk !== 'string' || !/^[0-9a-f]{64}$/.test(sk)) return '';
  const key = await crypto.subtle.importKey('raw', new TextEncoder().encode(secret), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  const sig = await crypto.subtle.sign('HMAC', key, new TextEncoder().encode(sk));
  return Array.from(new Uint8Array(sig).slice(0, 16), (x) => x.toString(16).padStart(2, '0')).join('');
}

// The college, major and campus the bookmark read from the page header (never the name or number).
const WHO_RE = /^[\p{L}\p{M} ().،,&/-]{2,80}$/u;
export function whoFrom(w) {
  const out = { campus: '', source: 'page' };
  if (!w || typeof w !== 'object') return out;
  for (const k of ['college', 'major', 'campus']) {
    const v = typeof w[k] === 'string' ? w[k].replace(/\s+/g, ' ').trim() : '';
    if (WHO_RE.test(v)) out[k] = v;
  }
  return out;
}

const str = (v, max) => (typeof v === 'string' ? v.replace(/\s+/g, ' ').trim().slice(0, max) : '');
const minute = (v) => Number.isInteger(v) && v >= 0 && v < 24 * 60;

// Keeps only the known fields, each checked. Returns null when the body is not a course table.
export function cleanSections(body) {
  if (!body || typeof body !== 'object') return null;
  const term = str(body.term, 10);
  if (!/^\d{4}-\d$/.test(term) || !Array.isArray(body.courses) || body.courses.length > MAX_COURSES) return null;
  const rows = [];
  const seenKeys = new Set();
  let total = 0;
  for (const c of body.courses) {
    const code = str(c?.code, 20);
    const name = str(c?.name, 150);
    if (!/^[\p{L}\p{N} ._-]{2,20}$/u.test(code) || !name || !Array.isArray(c.sections) || c.sections.length > MAX_SECTIONS) return null;
    const hours = Number.isInteger(c.hours) && c.hours >= 0 && c.hours <= 20 ? c.hours : null;
    total += c.sections.length;
    if (total > MAX_TOTAL_SECTIONS) return null;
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
      const key = `${code}|${type}|${number}`;
      if (seenKeys.has(key)) continue; // a section twice: kept once
      seenKeys.add(key);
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

// One line per section, sorted: two courses are the same when their lines are the same.
const fingerprint = (rows) => rows.map((r) => JSON.stringify([r.type, r.number, r.name, r.hours, r.status, r.instructor, r.linkedTo ?? null, r.meetings]))
  .sort().join('\n');
const sha = async (text) => Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text))).slice(0, 16), (x) => x.toString(16).padStart(2, '0')).join('');
// A version's id: the hash of its sections' lines.
export const versionId = (rows) => sha(fingerprint(rows));
const fromDb = (r) => ({ type: r.type, number: r.number, name: r.name, hours: r.hours, status: r.status, instructor: r.instructor, linkedTo: r.linked_to, meetings: JSON.parse(r.meetings) });

// Which courses changed: { code: true } for changed or new, false for the same as stored.
export function changedCourses(stored, incoming) {
  const group = (rows) => rows.reduce((m, r) => m.set(r.code, [...(m.get(r.code) || []), r]), new Map());
  const old = group(stored.map((r) => ({ code: r.code, ...fromDb(r) })));
  const out = {};
  for (const [code, rows] of group(incoming)) out[code] = !old.has(code) || fingerprint(old.get(code)) !== fingerprint(rows);
  return out;
}


// A quick check from the browser: /api/sections says if the database is linked and how many
// sections it holds (a count only, never the sections). Makes the table if it is not there yet.
export async function onRequestGet({ env }) {
  const json = (o, status = 200) => new Response(JSON.stringify(o), { status, headers: { 'content-type': 'application/json', 'cache-control': 'no-store' } });
  if (!env.DB) return json({ db: false, note: 'No D1 binding named DB on this deployment' });
  try {
    const [r, u] = await withTables(env.DB, () => Promise.all([env.DB.prepare('SELECT COUNT(*) AS n FROM sections').first(),
      env.DB.prepare('SELECT COALESCE(SUM(students), 0) AS n FROM usage').first()]));
    return json({ db: true, table: 'sections', sections: r?.n ?? 0, students: u?.n ?? 0 });
  } catch (e) {
    console.error('GET /api/sections', e); // the details go to the logs only
    return json({ db: true, error: 'unavailable' }, 500);
  }
}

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
  const anon = typeof body?.anon === 'string' && ANON_RE.test(body.anon) ? body.anon : '';
  if (!anon) return new Response(null, { status: 400 });
  const clean = cleanSections(body);
  if (!clean) return new Response(null, { status: 400 });
  if (!allowed('sections', request, anon)) return new Response(null, { status: 429 });
  if (!(await passOk(env, anon, body.pass))) return new Response(null, { status: 401 });
  const student = await studentKey(body.sk, env.STUDENT_SECRET);
  const voter = student ? 's:' + student : 'a:' + anon;
  const need = quorum(env);
  await withTables(env.DB, async () => {
    const { term } = clean;
    const codes = [...new Set(clean.rows.map((r) => r.code))];
    const marks = codes.map((_, i) => `?${i + 2}`).join(', ');
    // Reads are cheap on D1; writes are what the free plan counts, so everything is read first and
    // only what changed is written.
    const [{ results: stored = [] }, { results: mine = [] }] = await Promise.all([
      env.DB.prepare(`SELECT * FROM sections WHERE term = ?1 AND code IN (${marks})`).bind(term, ...codes).all(),
      env.DB.prepare('SELECT code, name FROM device_courses WHERE anon = ?1 AND term = ?2').bind(anon, term).all(),
    ]);
    const changed = changedCourses(stored, clean.rows);
    const day = dayOf(Date.now());
    const steps = [];
    const votes = [];
    for (const code of codes) {
      if (!changed[code]) { steps.push(env.DB.prepare(SEEN).bind(term, code, day)); continue; }
      const rows = clean.rows.filter((x) => x.code === code);
      const fp = await versionId(rows);
      votes.push({ code, fp, rows });
      steps.push(env.DB.prepare(VERSION).bind(term, code, fp, JSON.stringify(rows), day, ''));
      steps.push(env.DB.prepare(VOTE).bind(term, code, fp, voter, day));
    }
    // College and major as the portal page shows them (newer bookmark); else told from the courses.
    const page = whoFrom(body.who);
    const g = page.college && page.major ? page : { ...guessMajor(codes), campus: page.campus || '', source: 'guess' };
    if (body.count === true) steps.push(env.DB.prepare(COUNT).bind(term, g.college, g.major, day, anon));
    // The random browser id (track.js) gets the college and major, so its pages and clicks can be
    // read by college and major.
    steps.push(env.DB.prepare(DEVICE).bind(anon, g.college, g.major, day, g.campus || '', g.source, student));
    // The courses this browser imported this term (the newest import replaces the last one), written
    // only when they differ from what is kept.
    const names = new Map(clean.rows.map((r) => [r.code, r.name]));
    const kept = new Map(mine.map((r) => [r.code, r.name]));
    const same = kept.size === names.size && [...names].every(([c, n]) => kept.get(c) === n);
    if (!same) {
      steps.push(env.DB.prepare('DELETE FROM device_courses WHERE anon = ?1 AND term = ?2').bind(anon, term));
      for (const [code, name] of names) steps.push(env.DB.prepare('INSERT INTO device_courses (anon, term, code, name) VALUES (?1, ?2, ?3, ?4)').bind(anon, term, code, name));
    }
    await env.DB.batch(steps);
    if (!votes.length) return;

    // Versions that now have enough different students replace the shown sections of their course.
    const q = votes.map((_, i) => `(code = ?${2 * i + 2} AND fp = ?${2 * i + 3})`).join(' OR ');
    const { results: counts = [] } = await env.DB.prepare(`SELECT code, fp, COUNT(*) AS n FROM section_votes WHERE term = ?1 AND (${q}) GROUP BY code, fp`)
      .bind(term, ...votes.flatMap((v) => [v.code, v.fp])).all();
    const ready = votes.filter((v) => (counts.find((c) => c.code === v.code && c.fp === v.fp)?.n || 0) >= need);
    if (!ready.length) return;
    const swap = [];
    for (const v of ready) {
      // The version shown until now is kept as a version too (marked replaced), never lost.
      const old = stored.filter((r) => r.code === v.code).map((r) => ({ code: r.code, ...fromDb(r) }));
      if (old.length) {
        const oldRows = old.map((r) => ({ code: r.code, name: r.name, hours: r.hours, number: r.number, type: r.type, status: r.status, instructor: r.instructor, linkedTo: r.linkedTo ?? null, meetings: r.meetings }));
        const oldFp = await versionId(oldRows);
        swap.push(env.DB.prepare(VERSION).bind(term, v.code, oldFp, JSON.stringify(oldRows), stored.find((r) => r.code === v.code).first_seen, stored.find((r) => r.code === v.code).first_seen));
        swap.push(env.DB.prepare("UPDATE section_versions SET replaced = ?4 WHERE term = ?1 AND code = ?2 AND fp = ?3 AND replaced = ''").bind(term, v.code, oldFp, day));
      }
      swap.push(env.DB.prepare(DELETE).bind(term, v.code));
      for (const r of v.rows) swap.push(env.DB.prepare(INSERT).bind(term, r.code, r.type, r.number, r.name, r.hours, r.status, r.instructor, r.linkedTo, JSON.stringify(r.meetings), day));
      swap.push(env.DB.prepare("UPDATE section_versions SET accepted = ?4, replaced = '' WHERE term = ?1 AND code = ?2 AND fp = ?3").bind(term, v.code, v.fp, day));
    }
    await env.DB.batch(swap); // one transaction: a course is never left half replaced
  });
  return nothing;
}
