// The tables of Jadwal's D1 database (bound as DB). Each is made the first time it is needed.
// Nothing in them is about a named student: no name, student number, IP address or device details.
//   sections: the offered sections (see functions/api/sections.js)
//   usage:    students counted once per term, by college and major (counts only)
//   devices:  one row per random browser id: college, major and campus as the portal page shows
//             them (source 'page'), or told from the imported courses (source 'guess')
//   visits:   pages, clicks and time on each page: one row per visit of a browser (events as JSON);
//             each batch the browser sends is added to its visit's row (one write per batch)
//   device_courses: the courses each browser imported (course code and name, per term)
//   section_versions: every version of a course's sections ever sent (kept, never deleted): when it
//             was first sent, when it became the shown one (accepted) and when it was replaced
//   section_votes: who sent which version (the student key, else the browser id); a version is
//             shown to others only once enough different students sent the same one
//   students (a view): one line per browser: college, major, campus, imports, visits, events, courses,
//             and `person`: the student key when known (same student, several devices), else the browser id
// devices.student: a keyed hash of the student number (see functions/api/sections.js studentKey);
//   the number itself never reaches the server or the database.
// Everything is tied together by `anon`, the browser's random id.
export const TABLES = [
  `CREATE TABLE IF NOT EXISTS sections (
    term TEXT NOT NULL, code TEXT NOT NULL, type TEXT NOT NULL, number TEXT NOT NULL,
    name TEXT NOT NULL, hours INTEGER, status TEXT NOT NULL, instructor TEXT NOT NULL,
    linked_to TEXT, meetings TEXT NOT NULL,
    first_seen TEXT NOT NULL, last_seen TEXT NOT NULL, seen INTEGER NOT NULL DEFAULT 1,
    PRIMARY KEY (term, code, type, number))`,
  `CREATE TABLE IF NOT EXISTS usage (
    term TEXT NOT NULL, college TEXT NOT NULL, major TEXT NOT NULL, day TEXT NOT NULL,
    students INTEGER NOT NULL DEFAULT 0,
    PRIMARY KEY (term, college, major, day))`,
  `CREATE TABLE IF NOT EXISTS devices (
    anon TEXT PRIMARY KEY, college TEXT NOT NULL, major TEXT NOT NULL,
    first_seen TEXT NOT NULL, last_seen TEXT NOT NULL, imports INTEGER NOT NULL DEFAULT 1,
    campus TEXT NOT NULL DEFAULT '', source TEXT NOT NULL DEFAULT 'guess', student TEXT NOT NULL DEFAULT '')`,
  `CREATE TABLE IF NOT EXISTS visits (
    id INTEGER PRIMARY KEY AUTOINCREMENT, anon TEXT NOT NULL, visit TEXT NOT NULL, mode TEXT NOT NULL,
    day TEXT NOT NULL, first_ts INTEGER NOT NULL, last_ts INTEGER NOT NULL, events TEXT NOT NULL)`,
  `CREATE TABLE IF NOT EXISTS device_courses (
    anon TEXT NOT NULL, term TEXT NOT NULL, code TEXT NOT NULL, name TEXT NOT NULL,
    PRIMARY KEY (anon, term, code))`,
  `CREATE TABLE IF NOT EXISTS section_versions (
    term TEXT NOT NULL, code TEXT NOT NULL, fp TEXT NOT NULL, rows TEXT NOT NULL,
    first_seen TEXT NOT NULL, accepted TEXT NOT NULL DEFAULT '', replaced TEXT NOT NULL DEFAULT '',
    PRIMARY KEY (term, code, fp))`,
  `CREATE TABLE IF NOT EXISTS section_votes (
    term TEXT NOT NULL, code TEXT NOT NULL, fp TEXT NOT NULL, voter TEXT NOT NULL, day TEXT NOT NULL,
    PRIMARY KEY (term, code, fp, voter))`,
  'CREATE INDEX IF NOT EXISTS visits_day ON visits (day)',
];

const ready = new WeakMap(); // made once per worker and database
// Columns added after a table was first made (ALTER fails when the column is already there).
const ADDED = [
  "ALTER TABLE devices ADD COLUMN campus TEXT NOT NULL DEFAULT ''",
  "ALTER TABLE devices ADD COLUMN source TEXT NOT NULL DEFAULT 'guess'",
  "ALTER TABLE devices ADD COLUMN student TEXT NOT NULL DEFAULT ''",
];
// One row per visit. A table from before this rule can hold several rows of one visit (each batch
// was its own row), and then the unique index cannot be made, so every batch kept making a new
// row. Those rows are first merged into the oldest row of their visit (events in the order they
// came, first and last times widened), then the index is made, in one transaction. Runs only while
// the index is missing, so it costs nothing once done.
const HAS_ONE = "SELECT 1 AS ok FROM sqlite_master WHERE type = 'index' AND name = 'visits_one'";
const MERGE_VISITS = [
  `UPDATE visits SET
    first_ts = (SELECT MIN(v2.first_ts) FROM visits v2 WHERE v2.anon = visits.anon AND v2.visit = visits.visit),
    last_ts = (SELECT MAX(v2.last_ts) FROM visits v2 WHERE v2.anon = visits.anon AND v2.visit = visits.visit),
    events = (SELECT json_group_array(json(value)) FROM (SELECT j.value FROM visits v2, json_each(v2.events) j
      WHERE v2.anon = visits.anon AND v2.visit = visits.visit ORDER BY v2.id, j.key))
  WHERE id IN (SELECT MIN(id) FROM visits GROUP BY anon, visit HAVING COUNT(*) > 1)`,
  'DELETE FROM visits WHERE id NOT IN (SELECT MIN(id) FROM visits GROUP BY anon, visit)',
  'CREATE UNIQUE INDEX IF NOT EXISTS visits_one ON visits (anon, visit)',
];
async function oneRowPerVisit(DB) {
  if (await DB.prepare(HAS_ONE).first()) return;
  await DB.batch(MERGE_VISITS.map((sql) => DB.prepare(sql)));
}
// Views, made after the columns above exist (dropped first, so a changed view reaches old databases).
const VIEWS = [
  'DROP VIEW IF EXISTS students',
  // One line per browser with everything known about it, for reading in the D1 console.
  `CREATE VIEW IF NOT EXISTS students AS
    SELECT COALESCE(NULLIF(d.student, ''), d.anon) AS person, d.student, d.anon, d.college, d.major, d.campus, d.source, d.imports, d.first_seen, d.last_seen,
      (SELECT COUNT(DISTINCT v.visit) FROM visits v WHERE v.anon = d.anon) AS visits,
      (SELECT COALESCE(SUM(json_array_length(v.events)), 0) FROM visits v WHERE v.anon = d.anon) AS events,
      (SELECT MAX(v.last_ts) FROM visits v WHERE v.anon = d.anon) AS last_active_ts,
      (SELECT COUNT(*) FROM device_courses c WHERE c.anon = d.anon) AS courses
    FROM devices d`,
];

export function ensureTables(DB) {
  if (!ready.has(DB)) {
    ready.set(DB, DB.batch(TABLES.map((t) => DB.prepare(t)))
      .then(() => Promise.all(ADDED.map((sql) => DB.prepare(sql).run().catch(() => {}))))
      .then(() => oneRowPerVisit(DB).catch((e) => console.error('merging visit rows failed', e)))
      .then(() => DB.batch(VIEWS.map((v) => DB.prepare(v))))
      .catch((e) => { ready.delete(DB); throw e; }));
  }
  return ready.get(DB);
}

// Runs fn after making sure the tables exist. If a table was dropped meanwhile (by hand in the
// D1 console), it is made again and fn runs once more.
export async function withTables(DB, fn) {
  await ensureTables(DB);
  try { return await fn(); } catch (e) {
    if (!/no such table/i.test(String(e?.message || e))) throw e;
    ready.delete(DB);
    await ensureTables(DB);
    return fn();
  }
}

// Days are counted in Makkah time (UTC+3), like the students' own day.
export const dayOf = (ms) => new Date(ms + 3 * 60 * 60 * 1000).toISOString().slice(0, 10);

// A random browser id, as track.js makes it. Anything else is refused.
export const ANON_RE = /^[0-9a-f-]{8,40}$|^\d{8,40}$/;
