// The numbers of the owner's dashboard (/api/stats), read from Jadwal's D1 database.
// READ ONLY: every statement here is a SELECT (checked by readOnly() before it runs, and by the
// tests). Nothing is written, made or changed; if a table is missing the dashboard says so.
//
// Definitions (the dashboard shows them next to each number):
//   student  = `person`: the student key when the browser imported with one (the same student on
//              several devices counts once), else the browser's random id. A browser that never
//              imported has no row in `devices`, so it is its own person.
//   profile  = a person's college, major and campus: from their newest device row (last_seen).
//              No device row: «لم يستورد» (the filter value NONE).
//   range    = Riyadh days (UTC+3), from and to included, applied to each EVENT's own time, so a
//              visit that crosses midnight is split between its days.
//   real site only (visits.mode = 'real'): the demo and the sample data are left out.
//
// Cost on the free plan: each statement reads the visits rows that touch the range (plus the
// small devices table). D1 reports rows read; the dashboard shows the total of each load.
import { STR } from '../../public/i18n.js';

export const NONE = '__none__'; // filter value: people with no import (no device row)
export const EMPTY = '__empty__'; // filter value: an empty college, major or campus (e.g. no campus on the page)
export const DAY_RE = /^\d{4}-\d{2}-\d{2}$/;
const RIYADH = 3 * 60 * 60 * 1000;

// A Riyadh day's first and last millisecond (UTC epoch).
export const dayStart = (d) => Date.parse(d + 'T00:00:00Z') - RIYADH;
export const dayEnd = (d) => dayStart(d) + 864e5 - 1;
export const riyadhDay = (ms) => new Date(ms + RIYADH).toISOString().slice(0, 10);

// Buttons are tracked by their own words, in the student's language. English words are folded
// into the Arabic ones (from public/i18n.js), so one button is one line whatever the language.
function pairs(ar, en, out, clash) {
  for (const k of Object.keys(en || {})) {
    const a = ar?.[k], e = en[k];
    if (typeof e === 'string' && typeof a === 'string') {
      const ee = e.replace(/\s+/g, ' ').trim(), aa = a.replace(/\s+/g, ' ').trim();
      if (!ee || ee === aa || ee.length > 60) continue;
      if (out[ee] !== undefined && out[ee] !== aa) clash.add(ee); // one English word, two Arabic ones
      out[ee] = aa;
    } else if (e && typeof e === 'object' && a && typeof a === 'object') pairs(a, e, out, clash);
  }
  return out;
}
function labels() {
  const clash = new Set();
  const out = pairs(STR.ar, STR.en, {}, clash);
  for (const k of clash) delete out[k]; // e.g. «Later» is both the community window's and the donation's: left as it is
  return Object.assign(out, {
    // The tracked ids (data-track) of the buttons the funnel and the community card count, and the
    // words those buttons were tracked by before the ids (only where the words are theirs alone).
    'save:png': 'حفظ كصورة', 'save:pdf': 'حفظ PDF', 'save:ics': 'إضافة للتقويم',
    'صورة': 'حفظ كصورة', Image: 'حفظ كصورة', PDFPDF: 'حفظ PDF', 'Add to calendar': 'إضافة للتقويم',
    'invite:join': 'نافذة المجتمع: انضم', 'invite:joined': 'نافذة المجتمع: انضممت', 'invite:later': 'نافذة المجتمع: لاحقًا',
    'انضممت': 'نافذة المجتمع: انضممت', 'I joined': 'نافذة المجتمع: انضممت', 'لاحقًا': 'نافذة المجتمع: لاحقًا',
  });
}
export const LABELS = labels();

// The saves (the funnel's last step): on the results page only.
export const SAVE_TARGETS = ['save:png', 'save:pdf', 'save:ics', 'صورة', 'Image', 'PDFPDF', 'PDF', 'إضافة للتقويم', 'Add to calendar'];
// The community window: its buttons (ids, then their words before the ids).
export const INVITE_JOIN = ['invite:join'];
export const INVITE_JOINED = ['invite:joined', 'انضممت', 'I joined'];
export const INVITE_LATER = ['invite:later', 'لاحقًا']; // not «Later»: the donation bar's button says it too
// target = 'a' OR target = 'b' ...: on D1 an IN (...) list costs a row read per test, OR does not.
const anyOf = (col, a) => '(' + a.map((s) => `${col} = '${s.replace(/'/g, "''")}'`).join(' OR ') + ')';

// ?1 from (ms) ?2 to (ms) ?3 from day ?4 to day ?5 college ?6 major ?7 campus ?8 term, and the
// slot picked on a chart: ?9 one day ('' all) ?10 week day 0-6 (-1 all) ?11 hour 0-23 (-1 all).
// Every statement starts with BASE, which names all eleven, so each binds the same list. CTEs a
// statement does not use cost nothing.
//
// D1 counts every event read out of the JSON (json_each) as a row read, so the events are read
// only THREE times per load (byHour, pages, clicks), each grouped down in SQL; the rest is added
// up in JavaScript from those groups (shape() below), and the tests check it against raw counts.
const BASE = `WITH
p AS (SELECT ?1 AS from_ms, ?2 AS to_ms, ?3 AS from_day, ?4 AS to_day, ?5 AS college, ?6 AS major, ?7 AS campus, ?8 AS term, ?9 AS sel_day, ?10 AS sel_wd, ?11 AS sel_h),
dev AS (SELECT anon, COALESCE(NULLIF(student, ''), anon) AS person, college, major, campus, source, student, imports, first_seen, last_seen FROM devices),
prof AS (SELECT person, college, major, campus, source, has_key, devices, imports, first_day FROM (
  SELECT person, college, major, campus, source,
    MAX(student != '') OVER w AS has_key, COUNT(*) OVER w AS devices, SUM(imports) OVER w AS imports, MIN(first_seen) OVER w AS first_day,
    ROW_NUMBER() OVER (PARTITION BY person ORDER BY last_seen DESC, anon DESC) AS rn
  FROM dev WINDOW w AS (PARTITION BY person)) WHERE rn = 1),
fprof AS (SELECT prof.* FROM prof, p WHERE ${['college', 'major', 'campus'].map((k) => `(p.${k} = '' OR COALESCE(NULLIF(prof.${k}, ''), '${EMPTY}') = p.${k})`).join(' AND ')}),
vis AS (SELECT COALESCE(dev.person, v.anon) AS person, v.anon || '|' || v.visit AS visit, v.events
  FROM visits v LEFT JOIN dev ON dev.anon = v.anon, p
  WHERE v.mode = 'real' AND v.last_ts >= p.from_ms AND v.first_ts <= p.to_ms),
fvis AS (SELECT vis.* FROM vis LEFT JOIN prof ON prof.person = vis.person, p
  WHERE ${['college', 'major', 'campus'].map((k) => `(p.${k} = '' OR (CASE WHEN prof.person IS NULL THEN '${NONE}' ELSE COALESCE(NULLIF(prof.${k}, ''), '${EMPTY}') END) = p.${k})`).join('\n    AND ')}),
e AS (SELECT person, visit, ts, type, page, target, n, ms FROM (
    SELECT fvis.person, fvis.visit, json_extract(j.value, '$.ts') AS ts, json_extract(j.value, '$.type') AS type, json_extract(j.value, '$.page') AS page,
      json_extract(j.value, '$.target') AS target, json_extract(j.value, '$.n') AS n, json_extract(j.value, '$.ms') AS ms
    FROM fvis, json_each(fvis.events) j), p
  WHERE ts BETWEEN p.from_ms AND p.to_ms)
`;

// The slot picked on a chart (a day, a week day, an hour), for the two reads not grouped by hour.
// byHour is not cut here: shape() cuts it, so the day chart and the heat map can still show the
// days and hours around the one picked.
const RDAY = "date(ts / 1000, 'unixepoch', '+3 hours')";
const SLOT = `(p.sel_day = '' OR ${RDAY} = p.sel_day) AND (p.sel_wd < 0 OR CAST(strftime('%w', ts / 1000, 'unixepoch', '+3 hours') AS INTEGER) = p.sel_wd)
      AND (p.sel_h < 0 OR CAST(strftime('%H', ts / 1000, 'unixepoch', '+3 hours') AS INTEGER) = p.sel_h)`;
const SAVE = `(type = 'click' AND page = '/results' AND ${anyOf('target', SAVE_TARGETS)})`;
const hit = (a) => `(type = 'click' AND ${anyOf('target', a)})`;

// name -> SQL (after BASE).
export const QUERIES = {
  // 1) The events grouped by student, visit and Riyadh hour: everything about visits, days, hours,
  //    the funnel, searches and the community window is added up from these rows.
  byHour: `SELECT person, visit, date(ts / 1000, 'unixepoch', '+3 hours') AS d,
      CAST(strftime('%H', ts / 1000, 'unixepoch', '+3 hours') AS INTEGER) AS h, CAST(strftime('%w', ts / 1000, 'unixepoch', '+3 hours') AS INTEGER) AS wd,
      COUNT(*) AS events, SUM(type = 'import') AS imports, SUM(type = 'search') AS searches, SUM(${SAVE}) AS saves,
      TOTAL(CASE WHEN type = 'time' THEN ms END) AS time_ms,
      TOTAL(CASE WHEN type = 'search' THEN ms END) AS search_ms, SUM(type = 'search' AND ms IS NOT NULL) AS search_timed,
      TOTAL(CASE WHEN type = 'search' THEN n END) AS search_found, SUM(type = 'search' AND n IS NOT NULL) AS search_counted, SUM(type = 'search' AND n = 0) AS search_none,
      SUM(type = 'popup') AS popups, SUM(${hit(INVITE_JOIN)}) AS invite_join, SUM(${hit(INVITE_JOINED)}) AS invite_joined, SUM(${hit(INVITE_LATER)}) AS invite_later,
      SUM(type = 'click' AND target = 'out chat.whatsapp.com') AS whatsapp
    FROM e GROUP BY person, visit, d, h`,
  // 2) Pages: opened, by how many, and the time on screen (a visit with time on the page counts once).
  pages: `SELECT page, SUM(type = 'view') AS views, COUNT(DISTINCT CASE WHEN type = 'view' THEN person END) AS people,
      TOTAL(CASE WHEN type = 'time' THEN ms END) AS total_ms, COUNT(DISTINCT CASE WHEN type = 'time' THEN visit END) AS timed_visits
    FROM e, p WHERE (type = 'view' OR type = 'time') AND ${SLOT} GROUP BY page ORDER BY views DESC, page`,
  // 3) Clicks by student, page and the button's words (folded into one language in shape()).
  clicks: `SELECT person, page, target, COUNT(*) AS clicks FROM e, p WHERE type = 'click' AND ${SLOT} GROUP BY person, page, target`,
  // The first visit ever of each student (real site), for new against returning.
  firsts: `SELECT COALESCE(dev.person, v.anon) AS person, date(MIN(v.first_ts) / 1000, 'unixepoch', '+3 hours') AS first_day
    FROM visits v LEFT JOIN dev ON dev.anon = v.anon WHERE v.mode = 'real' GROUP BY 1`,
  // Each student's college, major and campus (newest device); joined to byHour in shape().
  profiles: `SELECT person, college, major, campus FROM fprof`,
  // Everyone who ever imported (all time, the filters apply, the dates do not), and who imported
  // for the first time inside the range (devices.first_seen, a Riyadh day).
  majorsAll: `SELECT college, major, campus, COUNT(*) AS people, SUM(devices) AS devices, SUM(imports) AS imports,
      SUM(source = 'page') AS from_page, SUM(has_key) AS with_key,
      SUM(first_day BETWEEN (SELECT from_day FROM p) AND (SELECT to_day FROM p)) AS new_in_range
    FROM fprof GROUP BY college, major, campus ORDER BY people DESC`,
  importWays: `SELECT source, has_key, COUNT(*) AS people, SUM(devices) AS devices, SUM(imports) AS imports FROM fprof GROUP BY source, has_key ORDER BY people DESC`,
  // Most imported courses (the term chosen), counted once per student, per major.
  courses: `SELECT college, major, code, name, people, rk FROM (
      SELECT f.college, f.major, c.code, MAX(c.name) AS name, COUNT(DISTINCT f.person) AS people,
        ROW_NUMBER() OVER (PARTITION BY f.college, f.major ORDER BY COUNT(DISTINCT f.person) DESC, c.code) AS rk
      FROM device_courses c JOIN dev d ON d.anon = c.anon JOIN fprof f ON f.person = d.person, p
      WHERE c.term = p.term GROUP BY f.college, f.major, c.code)
    WHERE rk <= 8 ORDER BY college, major, rk`,
  coursesAll: `SELECT c.code, MAX(c.name) AS name, COUNT(DISTINCT f.person) AS people
    FROM device_courses c JOIN dev d ON d.anon = c.anon JOIN fprof f ON f.person = d.person, p
    WHERE c.term = p.term GROUP BY c.code ORDER BY people DESC, c.code LIMIT 30`,
  // Sections of the term (all students; the college and major filters do not apply).
  sections: `SELECT COUNT(*) AS sections, COALESCE(SUM(status = 'closed'), 0) AS closed, COUNT(DISTINCT code) AS courses,
      MAX(last_seen) AS last_seen FROM sections, p WHERE sections.term = p.term`,
  // The term's sections as a week: each meeting (day 1 = Sunday, minutes from midnight) with its
  // section's status, counted. With a college, major or campus chosen: only the courses those
  // students imported. Spread over the hours in shape().
  sectionSlots: `SELECT json_extract(m.value, '$.day') AS day, json_extract(m.value, '$.start') AS start, json_extract(m.value, '$.end') AS end,
      s.status, COUNT(*) AS n
    FROM p, sections s LEFT JOIN (SELECT DISTINCT c.code FROM device_courses c JOIN dev d ON d.anon = c.anon JOIN fprof f ON f.person = d.person, p WHERE c.term = p.term) k ON k.code = s.code,
      json_each(s.meetings) m
    WHERE s.term = p.term AND ((p.college = '' AND p.major = '' AND p.campus = '') OR k.code IS NOT NULL)
    GROUP BY 1, 2, 3, 4`,
  // Every section of the same courses as the week above, with when it meets: a picked hour on the
  // week lists all the courses meeting then (not only the 40 most imported).
  sectionMeets: `SELECT s.code, s.name, s.type, s.number, s.status, s.meetings
    FROM p, sections s LEFT JOIN (SELECT DISTINCT c.code FROM device_courses c JOIN dev d ON d.anon = c.anon JOIN fprof f ON f.person = d.person, p WHERE c.term = p.term) k ON k.code = s.code
    WHERE s.term = p.term AND ((p.college = '' AND p.major = '' AND p.campus = '') OR k.code IS NOT NULL)
    ORDER BY s.code, s.type DESC, CAST(s.number AS INTEGER), s.number`,
  sectionGrid: `SELECT s.code, s.name, s.type, s.number, s.status, s.meetings, top.people FROM sections s JOIN (
      SELECT k.code, COALESCE(pop.people, 0) AS people FROM (SELECT DISTINCT code FROM sections, p WHERE sections.term = p.term) k
      LEFT JOIN (SELECT c.code, COUNT(DISTINCT f.person) AS people FROM device_courses c JOIN dev d ON d.anon = c.anon JOIN fprof f ON f.person = d.person, p
        WHERE c.term = p.term GROUP BY c.code) pop ON pop.code = k.code, p
      WHERE (p.college = '' AND p.major = '' AND p.campus = '') OR pop.people > 0
      ORDER BY people DESC, k.code LIMIT 40) top ON top.code = s.code, p
    WHERE s.term = p.term ORDER BY top.people DESC, s.code, s.type DESC, CAST(s.number AS INTEGER), s.number`,
  closedCourses: `SELECT code, MAX(name) AS name, COUNT(*) AS sections, SUM(status = 'closed') AS closed FROM sections, p
    WHERE sections.term = p.term GROUP BY code HAVING closed > 0 ORDER BY closed DESC, code LIMIT 25`,
  // Changes: a version that replaced another one inside the range (the change day = its accepted
  // day), and versions still waiting for enough students.
  changes: `SELECT v.code, (SELECT MAX(s.name) FROM sections s WHERE s.term = v.term AND s.code = v.code) AS name, v.accepted AS day
    FROM section_versions v, p WHERE v.term = p.term AND v.accepted BETWEEN p.from_day AND p.to_day
      AND EXISTS (SELECT 1 FROM section_versions o WHERE o.term = v.term AND o.code = v.code AND o.replaced = v.accepted)
    ORDER BY v.accepted DESC, v.code LIMIT 40`,
  pending: `SELECT v.code, v.first_seen AS day, (SELECT COUNT(*) FROM section_votes x WHERE x.term = v.term AND x.code = v.code AND x.fp = v.fp) AS votes
    FROM section_versions v, p WHERE v.term = p.term AND v.accepted = '' ORDER BY v.first_seen DESC, v.code LIMIT 40`,
  // The filter lists (everyone who ever imported) and the terms.
  options: `SELECT college, major, campus, COUNT(*) AS people FROM prof GROUP BY college, major, campus ORDER BY people DESC`,
  terms: `SELECT term FROM (SELECT DISTINCT term FROM device_courses UNION SELECT DISTINCT term FROM sections) ORDER BY term DESC`,
  // When tracking started and the newest event (real site), to show how far the data goes.
  span: `SELECT MIN(first_ts) AS first_ts, MAX(last_ts) AS last_ts, COUNT(*) AS visit_rows FROM visits WHERE mode = 'real'`,
};

const WRITE_RE = /\b(INSERT|UPDATE|DELETE|REPLACE|CREATE|DROP|ALTER|PRAGMA|ATTACH|DETACH|VACUUM|REINDEX)\b/i;
export function readOnly(sql) {
  const s = sql.trim();
  if (!/^(WITH|SELECT)\b/i.test(s) || WRITE_RE.test(s)) throw new Error('not a read: ' + s.slice(0, 40));
  return s;
}
export const statement = (name) => readOnly(BASE + QUERIES[name]);

// The checked filters from the address (?from=&to=&college=&major=&campus=&term=).
export function readFilters(params, now = Date.now()) {
  const today = riyadhDay(now);
  let to = DAY_RE.test(params.get('to') || '') ? params.get('to') : today;
  let from = DAY_RE.test(params.get('from') || '') ? params.get('from') : riyadhDay(dayStart(to) - 29 * 864e5);
  if (Number.isNaN(dayStart(from)) || Number.isNaN(dayStart(to))) { to = today; from = riyadhDay(dayStart(to) - 29 * 864e5); }
  if (from > to) [from, to] = [to, from];
  if (dayStart(to) - dayStart(from) > 400 * 864e5) from = riyadhDay(dayStart(to) - 400 * 864e5);
  const text = (k) => String(params.get(k) || '').replace(/\s+/g, ' ').trim().slice(0, 80);
  // The slot picked on a chart: a day inside the range, a week day (0 Sunday), an hour.
  const day = DAY_RE.test(params.get('day') || '') && params.get('day') >= from && params.get('day') <= to ? params.get('day') : '';
  const int = (k, max) => (/^\d{1,2}$/.test(params.get(k) || '') && Number(params.get(k)) <= max ? Number(params.get(k)) : -1);
  return { from, to, college: text('college'), major: text('major'), campus: text('campus'), term: text('term').match(/^\d{4}-\d$/)?.[0] || '', day, wd: int('wd', 6), hour: int('hour', 23) };
}

const bindings = (f) => [dayStart(f.from), dayEnd(f.to), f.from, f.to, f.college, f.major, f.campus, f.term, f.day ?? '', f.wd ?? -1, f.hour ?? -1];

// Runs every statement in one D1 batch (one round trip) and adds them up.
export async function loadStats(DB, f) {
  const names = Object.keys(QUERIES);
  const term = f.term || (await DB.prepare(statement('terms')).bind(...bindings(f)).first())?.term || '';
  const filters = { ...f, term };
  const args = bindings(filters);
  const out = await DB.batch(names.map((n) => DB.prepare(statement(n)).bind(...args)));
  const r = Object.fromEntries(names.map((n, i) => [n, out[i]?.results || []]));
  const rowsRead = out.reduce((s, x) => s + (x?.meta?.rows_read || 0), 0);
  return shape(r, filters, rowsRead);
}

// Fills the days with nothing (so the chart shows a zero, not a gap).
function allDays(from, to, by) {
  const days = [];
  for (let t = dayStart(from); t <= dayStart(to); t += 864e5) {
    const d = riyadhDay(t);
    days.push(by.get(d) || { day: d, people: 0, visits: 0, new_people: 0, imports: 0, searches: 0, importers: 0 });
  }
  return days;
}
const inc = (m, k, by = 1) => m.set(k, (m.get(k) || 0) + by);
const addTo = (m, k, v) => { let s = m.get(k); if (!s) m.set(k, (s = new Set())); s.add(v); return s; };

// Meetings spread over the hours they touch: day (1 Sunday) x hour -> sections meeting then.
export function spreadSlots(rows) {
  const cells = new Map();
  for (const x of rows) {
    if (!(x.end > x.start)) continue;
    for (let h = Math.floor(x.start / 60); h * 60 < x.end; h++) {
      const k = `${x.day}-${h}`;
      const c = cells.get(k) || { day: x.day, h, all: 0, closed: 0 };
      c.all += x.n; if (x.status === 'closed') c.closed += x.n;
      cells.set(k, c);
    }
  }
  return [...cells.values()].sort((a, b) => a.day - b.day || a.h - b.h);
}
// The section rows grouped by course, in the order of the query (most imported first).
function gridOf(rows) {
  const by = new Map();
  for (const x of rows) {
    let c = by.get(x.code);
    if (!c) by.set(x.code, (c = { code: x.code, name: x.name, people: x.people ?? null, sections: [] }));
    // When it meets (day 1 Sunday, minutes from midnight), for picking an hour on the sections' week.
    let m = [];
    try { m = JSON.parse(x.meetings || '[]'); } catch { m = []; }
    const meets = (Array.isArray(m) ? m : []).filter((t) => Number.isInteger(t?.day) && t.end > t.start).map((t) => [t.day, t.start, t.end]);
    c.sections.push({ type: x.type, number: x.number, status: x.status, meets });
  }
  return [...by.values()];
}

// The rows of the three event reads added up into the dashboard's numbers. Sets of people and
// visits stay inside this function: only their sizes are returned.
export function shape(r, filters, rowsRead = 0) {
  const one = (k) => r[k][0] || {};
  const first = new Map(r.firsts.map((x) => [x.person, x.first_day]));
  const prof = new Map(r.profiles.map((x) => [x.person, x]));
  const rows = r.byHour;

  const people = new Set(), visits = new Set();
  const per = new Map(); // person -> { i, s, v, visits:Set }
  const visitMs = new Map(); // visit -> time on screen
  const days = new Map(); // day -> { people:Set, visits:Set, new:Set, importers:Set, imports, searches }
  const heat = new Map(), hours = new Map(); // "wd-h" / h -> { visits:Set, people:Set }
  const t = { events: 0, imports: 0, searches: 0, saves: 0 };
  const importers = new Set(), searchers = new Set(), savers = new Set();
  const s = { timed: 0, ms: 0, counted: 0, found: 0, none: 0 };
  const c = { shown: 0, join: 0, joined: 0, later: 0, whatsapp: 0 };
  const shownBy = new Set(), joinedBy = new Set(), whatsappBy = new Set();
  const invite = new Map(); // visit -> the community window's showings and buttons
  const active = new Map(); // college|major|campus -> { active:Set, imported:Set }

  const day = filters.day || '', wd = filters.wd ?? -1, hr = filters.hour ?? -1;
  for (const x of rows) {
    const onDay = !day || x.d === day, inSlot = (wd < 0 || x.wd === wd) && (hr < 0 || x.h === hr);
    // The heat map: every hour of the days picked (the slot is shown on it, not cut out of it).
    if (onDay) for (const [m, k] of [[heat, `${x.wd}-${x.h}`], [hours, x.h]]) {
      let g = m.get(k);
      if (!g) m.set(k, (g = { wd: x.wd, h: x.h, visits: new Set(), people: new Set() }));
      g.visits.add(x.visit); g.people.add(x.person);
    }
    if (!inSlot) continue;
    // The day chart: every day of the range, in the slot.
    let d = days.get(x.d);
    if (!d) days.set(x.d, (d = { day: x.d, people: new Set(), visits: new Set(), new: new Set(), importers: new Set(), imports: 0, searches: 0 }));
    d.people.add(x.person); d.visits.add(x.visit); d.imports += x.imports; d.searches += x.searches;
    if (first.get(x.person) === x.d) d.new.add(x.person);
    if (x.imports) d.importers.add(x.person);
    if (!onDay) continue;
    // Everything else: the day and the slot.
    people.add(x.person); visits.add(x.visit);
    const p = per.get(x.person) || { i: false, s: false, v: false, visits: new Set() };
    p.i ||= x.imports > 0; p.s ||= x.searches > 0; p.v ||= x.saves > 0; p.visits.add(x.visit);
    per.set(x.person, p);
    inc(visitMs, x.visit, x.time_ms);
    if (x.imports) importers.add(x.person);
    if (x.searches) searchers.add(x.person);
    if (x.saves) savers.add(x.person);
    t.events += x.events; t.imports += x.imports; t.searches += x.searches; t.saves += x.saves;
    s.timed += x.search_timed; s.ms += x.search_ms; s.counted += x.search_counted; s.found += x.search_found; s.none += x.search_none;
    c.whatsapp += x.whatsapp;
    // The community window, per visit: its buttons count only in a visit where it was shown (words
    // like «انضممت» were tracked before the window's showing was, and could come from elsewhere).
    const iv = invite.get(x.visit) || { person: x.person, popups: 0, join: 0, joined: 0, later: 0 };
    iv.popups += x.popups; iv.join += x.invite_join; iv.joined += x.invite_joined; iv.later += x.invite_later;
    invite.set(x.visit, iv);
    if (x.whatsapp) whatsappBy.add(x.person);
    const pr = prof.get(x.person);
    const key = pr ? JSON.stringify([pr.college, pr.major, pr.campus]) : 'null';
    let a = active.get(key);
    if (!a) active.set(key, (a = { college: pr?.college ?? null, major: pr?.major ?? null, campus: pr?.campus ?? null, active: new Set(), imported: new Set() }));
    a.active.add(x.person);
    if (x.imports) a.imported.add(x.person);
  }

  for (const iv of invite.values()) {
    if (!iv.popups) continue;
    c.shown += iv.popups; c.join += iv.join; c.joined += iv.joined; c.later += iv.later;
    shownBy.add(iv.person);
    if (iv.join || iv.joined) joinedBy.add(iv.person);
  }
  const daily = new Map([...days].map(([k, d]) => [k, { day: k, people: d.people.size, visits: d.visits.size, new_people: d.new.size, imports: d.imports, searches: d.searches, importers: d.importers.size }]));
  const flat = (m) => [...m.values()].map((g) => ({ wd: g.wd, h: g.h, visits: g.visits.size, people: g.people.size }));
  const scr = [...visitMs.values()];
  const timed = scr.filter((x) => x > 0).sort((a, b) => a - b);
  const bucket = (lo, hi) => scr.filter((x) => x >= lo && x < hi && x > 0).length;
  const perVisits = new Map();
  for (const p of per.values()) inc(perVisits, Math.min(p.visits.size, 10));
  const pl = [...per.values()];
  const newPeople = [...people].filter((p) => first.get(p) >= (day || filters.from)).length;

  // Clicks: English words folded into Arabic ones, then counted (people exactly, once per button).
  const clickMap = new Map();
  for (const x of r.clicks) {
    const target = LABELS[x.target] || x.target || '';
    const k = x.page + '\u0000' + target;
    let g = clickMap.get(k);
    if (!g) clickMap.set(k, (g = { page: x.page, target, clicks: 0, people: new Set() }));
    g.clicks += x.clicks; g.people.add(x.person);
  }
  const clicks = [...clickMap.values()].map((g) => ({ page: g.page, target: g.target, clicks: g.clicks, people: g.people.size }))
    .sort((a, b) => b.clicks - a.clicks || b.people - a.people || (a.page + a.target < b.page + b.target ? -1 : 1)).slice(0, 60);

  return {
    filters,
    span: one('span'),
    totals: { people: people.size, visits: visits.size, events: t.events, importers: importers.size, imports: t.imports, searchers: searchers.size, searches: t.searches,
      savers: savers.size, saves: t.saves, no_profile: [...people].filter((p) => !prof.has(p)).length },
    daily: allDays(filters.from, filters.to, daily),
    heat: flat(heat).sort((a, b) => a.wd - b.wd || a.h - b.h),
    hours: flat(hours).map(({ h, visits: v, people: pp }) => ({ h, visits: v, people: pp })).sort((a, b) => a.h - b.h),
    newReturning: { new_people: newPeople, returning_people: people.size - newPeople },
    visitsPerPerson: [...perVisits].sort((a, b) => a[0] - b[0]).map(([v, n]) => ({ visits: v, people: n })),
    visitTime: {
      visits: scr.length, no_time: scr.filter((x) => !x).length,
      b0: bucket(0, 30e3), b1: bucket(30e3, 120e3), b2: bucket(120e3, 300e3), b3: bucket(300e3, 900e3), b4: bucket(900e3, Infinity),
      avg_ms: timed.length ? timed.reduce((a, b) => a + b, 0) / timed.length : null,
      median: timed.length ? (timed[Math.floor((timed.length - 1) / 2)] + timed[Math.floor(timed.length / 2)]) / 2 : null,
      p90: timed.length ? timed[Math.ceil(0.9 * timed.length) - 1] : null, count: timed.length,
    },
    funnel: { opened: pl.length, imported: pl.filter((p) => p.i).length, searched: pl.filter((p) => p.i && p.s).length, saved: pl.filter((p) => p.i && p.s && p.v).length,
      any_searched: pl.filter((p) => p.s).length, any_saved: pl.filter((p) => p.v).length },
    pages: r.pages,
    clicks,
    search: { searches: t.searches, avg_ms: s.timed ? s.ms / s.timed : null, avg_found: s.counted ? s.found / s.counted : null, none_found: s.none },
    community: { shown: c.shown, shown_people: shownBy.size, join_clicks: c.join, joined_clicks: c.joined, later_clicks: c.later, joined_people: joinedBy.size,
      whatsapp_clicks: c.whatsapp, whatsapp_people: whatsappBy.size },
    majorsActive: [...active.values()].map((a) => ({ college: a.college, major: a.major, campus: a.campus, active: a.active.size, imported: a.imported.size })).sort((a, b) => b.active - a.active),
    majorsAll: r.majorsAll,
    importWays: r.importWays,
    courses: r.courses,
    coursesAll: r.coursesAll,
    sections: one('sections'),
    closedCourses: r.closedCourses,
    sectionWeek: spreadSlots(r.sectionSlots),
    sectionGrid: gridOf(r.sectionGrid),
    sectionMeets: gridOf(r.sectionMeets),
    changes: r.changes,
    pending: r.pending,
    options: r.options,
    terms: r.terms.map((x) => x.term),
    rowsRead,
  };
}
