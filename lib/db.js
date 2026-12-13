// The tables of Jadwal's D1 database (bound as DB). Each is made the first time it is needed.
// Nothing in them is about a named student: no name, student number, IP address or device details.
//   sections: the offered sections (see functions/api/sections.js)
//   usage:    students counted once per term, by college and major (counts only)
//   devices:  one row per random browser id: college, major and campus as the portal page shows
//             them (source 'page'), or told from the imported courses (source 'guess')
//   visits:   pages, clicks and time on each page: one row per batch the browser sends (a list of
//             events as JSON), so a whole visit costs one or a few writes, not one per click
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
    campus TEXT NOT NULL DEFAULT '', source TEXT NOT NULL DEFAULT 'guess')`,
  `CREATE TABLE IF NOT EXISTS visits (
    id INTEGER PRIMARY KEY AUTOINCREMENT, anon TEXT NOT NULL, visit TEXT NOT NULL, mode TEXT NOT NULL,
    day TEXT NOT NULL, first_ts INTEGER NOT NULL, last_ts INTEGER NOT NULL, events TEXT NOT NULL)`,
  'CREATE INDEX IF NOT EXISTS visits_day ON visits (day)',
  'CREATE INDEX IF NOT EXISTS visits_anon ON visits (anon)',
];

const ready = new WeakMap(); // made once per worker and database
// Columns added after a table was first made (ALTER fails when the column is already there).
const ADDED = [
  "ALTER TABLE devices ADD COLUMN campus TEXT NOT NULL DEFAULT ''",
  "ALTER TABLE devices ADD COLUMN source TEXT NOT NULL DEFAULT 'guess'",
];
export function ensureTables(DB) {
  if (!ready.has(DB)) {
    ready.set(DB, DB.batch(TABLES.map((t) => DB.prepare(t)))
      .then(() => Promise.all(ADDED.map((sql) => DB.prepare(sql).run().catch(() => {}))))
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
