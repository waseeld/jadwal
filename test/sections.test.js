// The section collector (functions/api/sections.js): keeps only the course table, never the
// student, refuses anything that is not one, and keeps each section once.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { DatabaseSync } from 'node:sqlite';
import { cleanSections, onRequestPost, onRequestGet } from '../functions/api/sections.js';

const sample = JSON.parse(readFileSync(new URL('../demo/sample.json', import.meta.url), 'utf8'));
const body = { term: '1448-2', courses: sample.courses };

// D1 is SQLite: a small D1 over Node's own SQLite, so the real SQL runs.
function fakeDB() {
  const db = new DatabaseSync(':memory:');
  const stmt = (sql, args = []) => ({
    sql, args,
    bind: (...a) => stmt(sql, a),
    run: async () => { db.prepare(sql).run(...args); return {}; },
    all: async () => ({ results: db.prepare(sql).all(...args) }),
    first: async () => db.prepare(sql).get(...args) ?? null,
  });
  return {
    db,
    prepare: (sql) => stmt(sql),
    async batch(list) {
      db.exec('BEGIN');
      try { for (const s of list) db.prepare(s.sql).run(...s.args); db.exec('COMMIT'); } catch (e) { db.exec('ROLLBACK'); throw e; }
    },
    rows: (code) => db.prepare('SELECT * FROM sections' + (code ? ' WHERE code = ?' : '') + ' ORDER BY code, type, number').all(...(code ? [code] : [])),
  };
}
const post = (b, env, headers = {}) => onRequestPost({ env, request: new Request('https://jadwal-iu.pages.dev/api/sections', { method: 'POST', headers: { origin: 'https://jadwal-iu.pages.dev', ...headers }, body: typeof b === 'string' ? b : JSON.stringify(b) }) });

test('keeps only the course table fields', () => {
  const c = cleanSections({ ...body, studentName: 'x', studentId: '123' });
  assert.equal(c.term, '1448-2');
  assert.equal(c.rows.length, sample.courses.reduce((n, x) => n + x.sections.length, 0));
  assert.deepEqual(Object.keys(c.rows[0]).sort(), ['code', 'hours', 'instructor', 'linkedTo', 'meetings', 'name', 'number', 'status', 'type']);
  assert.ok(!JSON.stringify(c).includes('studentId'));
});

test('refuses what is not a course table', () => {
  assert.equal(cleanSections(null), null);
  assert.equal(cleanSections({ term: 'x', courses: [] }), null);
  assert.equal(cleanSections({ term: '1448-2', courses: [] }), null);
  assert.equal(cleanSections({ term: '1448-2', courses: [{ code: '<script>', name: 'a', sections: [] }] }), null);
  const bad = structuredClone(body); bad.courses[0].sections[0].meetings[0].end = 99999;
  assert.equal(cleanSections(bad), null);
});

test('the same import again changes nothing but the count', async () => {
  const DB = fakeDB();
  assert.equal((await post(body, { DB })).status, 204);
  const first = DB.rows();
  assert.equal(first.length, sample.courses.reduce((n, x) => n + x.sections.length, 0));
  await post(body, { DB });
  const again = DB.rows();
  assert.equal(again.length, first.length);
  assert.ok(again.every((r) => r.seen === 2));
  assert.deepEqual(again.map((r) => r.meetings), first.map((r) => r.meetings));
});

test('one section of a course changed: the whole course is replaced by the new import', async () => {
  const DB = fakeDB();
  await post(body, { DB });
  const code = sample.courses[0].code, other = sample.courses[1].code;
  const next = structuredClone(body);
  const c = next.courses[0];
  c.sections[0].meetings = [{ day: 2, start: 660, end: 780, room: '101' }]; // a new time
  const gone = c.sections.pop(); // and a section no longer offered
  await post(next, { DB });
  const rows = DB.rows(code);
  assert.equal(rows.length, c.sections.length, 'the old set is gone');
  assert.ok(!rows.some((r) => r.number === gone.number && r.type === gone.type));
  assert.deepEqual(JSON.parse(rows.find((r) => r.number === c.sections[0].number && r.type === c.sections[0].type).meetings), c.sections[0].meetings);
  assert.ok(rows.every((r) => r.seen === 1), 'new rows start again');
  assert.ok(DB.rows(other).every((r) => r.seen === 2), 'an unchanged course is only counted');
});

test('a student who sees only some courses leaves the others alone', async () => {
  const DB = fakeDB();
  await post(body, { DB });
  await post({ term: body.term, courses: [body.courses[2]] }, { DB });
  assert.equal(DB.rows().length, sample.courses.reduce((n, x) => n + x.sections.length, 0));
});

test('a section is unique: the database refuses a second copy', async () => {
  const DB = fakeDB();
  await post(body, { DB });
  const r = DB.rows()[0];
  assert.throws(() => DB.db.prepare('INSERT INTO sections (term, code, type, number, name, status, instructor, meetings, first_seen, last_seen) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)')
    .run(r.term, r.code, r.type, r.number, 'x', 'open', '', '[]', 'd', 'd'), /UNIQUE/);
  const twice = structuredClone(body); twice.courses[0].sections.push(twice.courses[0].sections[0]);
  assert.equal((await post(twice, { DB })).status, 204, 'a section sent twice is kept once');
});

test('no database: does nothing; other sites and junk are refused', async () => {
  assert.equal((await post(body, {})).status, 204);
  const DB = fakeDB();
  assert.equal((await post(body, { DB }, { origin: 'https://evil.example' })).status, 403);
  assert.equal((await post('{not json', { DB })).status, 400);
  assert.equal((await post('x'.repeat(300 * 1024), { DB })).status, 413);
  assert.equal(DB.db.prepare("SELECT name FROM sqlite_master WHERE name = 'sections'").all().length, 0, 'nothing was written');
});

test('the check page says if the database is linked, with a count only', async () => {
  assert.deepEqual(await (await onRequestGet({ env: {} })).json(), { db: false, note: 'No D1 binding named DB on this deployment' });
  const DB = fakeDB();
  assert.deepEqual(await (await onRequestGet({ env: { DB } })).json(), { db: true, table: 'sections', sections: 0 });
  await post(body, { DB });
  assert.equal((await (await onRequestGet({ env: { DB } })).json()).sections, DB.rows().length);
});

test('latest: gives back the newest sections of the asked courses only', async () => {
  const { onRequestGet: latest } = await import('../functions/api/latest.js');
  const DB = fakeDB();
  const ask = (q) => latest({ env: { DB }, request: new Request('https://x.dev/api/latest?' + q) });
  assert.deepEqual(await (await ask('term=1448-2&codes=x')).json(), { courses: [] }, 'no table yet');
  await post(body, { DB });
  const a = sample.courses[0], b = sample.courses[1];
  const r = await (await ask(`term=1448-2&codes=${encodeURIComponent(a.code + ',' + b.code)}`)).json();
  assert.deepEqual(r.courses.map((c) => c.code).sort(), [a.code, b.code].sort());
  const got = r.courses.find((c) => c.code === a.code);
  assert.equal(got.sections.length, a.sections.length);
  const s0 = a.sections[0], g0 = got.sections.find((s) => s.number === s0.number && s.type === s0.type);
  assert.deepEqual(g0.meetings, s0.meetings);
  assert.equal(g0.instructor, s0.instructor);
  assert.equal((await ask('term=bad&codes=x')).status, 400);
  assert.equal((await ask('term=1448-2&codes=')).status, 400);
});
