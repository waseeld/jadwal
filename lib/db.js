// The tables of Jadwal's D1 database (bound as DB). Each is made the first time it is needed.
// Nothing in them is about a named student: no name, student number, IP address or device details.
//   sections: the offered sections (see functions/api/sections.js)
//   usage:    students counted once per term, by college and major (counts only)
//   devices:  one row per random browser id: the college and major told from its imports
//   events:   pages, clicks and time on each page, per random browser id and visit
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
    first_seen TEXT NOT NULL, last_seen TEXT NOT NULL, imports INTEGER NOT NULL DEFAULT 1)`,
  `CREATE TABLE IF NOT EXISTS events (
    id INTEGER PRIMARY KEY AUTOINCREMENT, anon TEXT NOT NULL, visit TEXT NOT NULL, mode TEXT NOT NULL,
    ts INTEGER NOT NULL, day TEXT NOT NULL, type TEXT NOT NULL, page TEXT NOT NULL,
    target TEXT NOT NULL, n INTEGER, ms INTEGER)`,
  'CREATE INDEX IF NOT EXISTS events_day ON events (day)',
  'CREATE INDEX IF NOT EXISTS events_anon ON events (anon)',
];

const ready = new WeakMap(); // made once per worker and database
export function ensureTables(DB) {
  if (!ready.has(DB)) ready.set(DB, DB.batch(TABLES.map((t) => DB.prepare(t))).catch((e) => { ready.delete(DB); throw e; }));
  return ready.get(DB);
}

// Days are counted in Makkah time (UTC+3), like the students' own day.
export const dayOf = (ms) => new Date(ms + 3 * 60 * 60 * 1000).toISOString().slice(0, 10);

// A random browser id, as track.js makes it. Anything else is refused.
export const ANON_RE = /^[0-9a-f-]{8,40}$|^\d{8,40}$/;
