// Made-up data for the dashboard tests (test/admin.test.js): the same every run, full of edge cases.
import { DatabaseSync } from 'node:sqlite';
import { TABLES } from '../lib/db.js';
import { dayStart, riyadhDay } from '../admin/lib/stats.js';

const H = 3600e3, D = 864e5;
// A small seeded random, so the made-up data is the same every run.
function rng(seed) { return () => { seed = (seed * 1103515245 + 12345) % 2147483648; return seed / 2147483648; }; }

const T0 = dayStart('2026-12-01'); // Riyadh midnight
export function makeData() {
  const r = rng(7);
  const pick = (a) => a[Math.floor(r() * a.length)];
  const majors = [['الشريعة', 'الشريعة', 'المدينة', 'page'], ['الحديث', 'الحديث', 'المدينة', 'page'], ['غير معروف', 'غير معروف', '', 'guess'], ['الدعوة', 'الدعوة', 'الرياض', 'guess']];
  const anons = Array.from({ length: 40 }, (_, i) => `aaaaaaaa-0000-4000-8000-${String(i).padStart(12, '0')}`);
  const devices = [];
  anons.forEach((anon, i) => {
    if (i % 5 === 4) return; // never imported: no device row
    const m = majors[i % majors.length];
    // Students 0..5 have a key; 0 and 1 are the same student (two devices, different majors seen).
    const student = i < 6 ? (i <= 1 ? 'k-same' : `k-${i}`) : '';
    devices.push({ anon, college: m[0], major: i === 1 ? 'الحديث' : m[1], campus: m[2], source: m[3], student, imports: 1 + (i % 3),
      first_seen: riyadhDay(T0 + (i % 12) * D), last_seen: riyadhDay(T0 + (i % 12) * D + (i === 1 ? 5 * D : 0)) });
  });
  const visits = [];
  const targets = ['link #/plan', 'Later', 'لاحقًا', 'save:png', 'PDFPDF', 'Add to calendar', 'out chat.whatsapp.com', 'invite:join', 'invite:joined', 'Image', 'ابدأ'];
  const pages = ['/', '/import', '/plan', '/results', '/data'];
  for (let k = 0; k < 260; k++) {
    const anon = pick(anons);
    const mode = k % 13 === 0 ? 'demo' : k % 17 === 0 ? 'sample' : 'real';
    // Most visits in December; some cross Riyadh midnight (start at 23:50).
    const start = T0 + Math.floor(r() * 20) * D + (k % 9 === 0 ? 23 * H + 50 * 60e3 : Math.floor(r() * 24) * H);
    let ts = start;
    const events = [];
    const n = 1 + Math.floor(r() * 12);
    for (let j = 0; j < n; j++) {
      const page = pick(pages);
      const kind = pick(['view', 'view', 'time', 'click', 'click', 'import', 'search', 'popup']);
      const e = { ts, type: kind, page, target: kind === 'click' ? pick(targets) : kind === 'popup' ? 'community' : '', n: null, ms: null };
      if (kind === 'time') e.ms = Math.floor(r() * 600e3);
      if (kind === 'search') { e.ms = Math.floor(r() * 3000); e.n = Math.floor(r() * 4); }
      if (kind === 'import') e.n = 5 + Math.floor(r() * 5);
      events.push(e);
      ts += Math.floor(r() * 9 * 60e3);
    }
    if (k % 11 === 0) events.push({ ts: events.at(-1).ts, type: 'click', page: '/results', target: 'Image', n: null, ms: null });
    visits.push({ anon, visit: `v${k}`, mode, day: riyadhDay(events[0].ts), first_ts: events[0].ts, last_ts: events.at(-1).ts, events });
  }
  const courses = [];
  devices.forEach((d, i) => { for (let c = 0; c < 4; c++) courses.push({ anon: d.anon, term: i % 7 === 0 ? '1448-1' : '1448-2', code: `حدث ${100 + ((i + c) % 9)}`, name: `مقرر ${(i + c) % 9}` }); });
  const sections = [];
  for (let c = 0; c < 9; c++) for (let s = 1; s <= 3; s++) sections.push({ term: '1448-2', code: `حدث ${100 + c}`, type: 'theory', number: String(s), name: `مقرر ${c}`, status: (c + s) % 3 ? 'open' : 'closed',
    meetings: [{ day: 1 + ((c + s) % 5), start: 480 + 60 * ((c * s) % 8), end: 480 + 60 * ((c * s) % 8) + (s === 2 ? 100 : 50) }, ...(c % 2 ? [{ day: 1 + ((c + s + 2) % 5), start: 600, end: 650 }] : [])] });
  const versions = [
    { code: 'حدث 100', fp: 'a', accepted: '2026-12-01', replaced: '2026-12-05' },
    { code: 'حدث 100', fp: 'b', accepted: '2026-12-05', replaced: '' },
    { code: 'حدث 101', fp: 'c', accepted: '2026-12-02', replaced: '' },
    { code: 'حدث 102', fp: 'd', accepted: '', replaced: '' },
  ];
  const votes = [{ code: 'حدث 102', fp: 'd', voter: 'a:1' }, { code: 'حدث 100', fp: 'b', voter: 'a:1' }, { code: 'حدث 100', fp: 'b', voter: 'a:2' }];
  return { devices, visits, courses, sections, versions, votes };
}

export function load(data) {
  const db = new DatabaseSync(':memory:');
  for (const t of TABLES) db.exec(t);
  for (const sql of ["ALTER TABLE devices ADD COLUMN campus TEXT NOT NULL DEFAULT ''", "ALTER TABLE devices ADD COLUMN source TEXT NOT NULL DEFAULT 'guess'", "ALTER TABLE devices ADD COLUMN student TEXT NOT NULL DEFAULT ''"]) { try { db.exec(sql); } catch { /* there */ } }
  const ins = (sql, rows, f) => { const s = db.prepare(sql); for (const x of rows) s.run(...f(x)); };
  ins('INSERT INTO devices (anon, college, major, campus, source, student, imports, first_seen, last_seen) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)', data.devices,
    (d) => [d.anon, d.college, d.major, d.campus, d.source, d.student, d.imports, d.first_seen, d.last_seen]);
  ins('INSERT INTO visits (anon, visit, mode, day, first_ts, last_ts, events) VALUES (?, ?, ?, ?, ?, ?, ?)', data.visits,
    (v) => [v.anon, v.visit, v.mode, v.day, v.first_ts, v.last_ts, JSON.stringify(v.events)]);
  ins('INSERT INTO device_courses (anon, term, code, name) VALUES (?, ?, ?, ?)', data.courses, (c) => [c.anon, c.term, c.code, c.name]);
  ins(`INSERT INTO sections (term, code, type, number, name, hours, status, instructor, meetings, first_seen, last_seen) VALUES (?, ?, ?, ?, ?, 2, ?, '', ?, '2026-12-01', '2026-12-03')`, data.sections,
    (s) => [s.term, s.code, s.type, s.number, s.name, s.status, JSON.stringify(s.meetings)]);
  ins(`INSERT INTO section_versions (term, code, fp, rows, first_seen, accepted, replaced) VALUES ('1448-2', ?, ?, '[]', '2026-12-01', ?, ?)`, data.versions, (v) => [v.code, v.fp, v.accepted, v.replaced]);
  ins(`INSERT INTO section_votes (term, code, fp, voter, day) VALUES ('1448-2', ?, ?, ?, '2026-12-01')`, data.votes, (v) => [v.code, v.fp, v.voter]);
  return db;
}

