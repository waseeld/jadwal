// The section collector (functions/api/sections.js): keeps only the course table, never the
// student, refuses anything that is not one, and keeps each section once.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { cleanSections, onRequestPost } from '../functions/api/sections.js';

const sample = JSON.parse(readFileSync(new URL('../demo/sample.json', import.meta.url), 'utf8'));
const body = { term: '1448-2', courses: sample.courses };

// A small stand-in for D1: remembers rows by their key, like the real upsert.
function fakeDB() {
  const rows = new Map();
  return {
    rows,
    prepare(sql) {
      return {
        run: async () => ({}),
        bind: (...a) => ({ sql, a }),
      };
    },
    async batch(list) {
      for (const { a } of list) {
        const key = a.slice(0, 4).join('|');
        const old = rows.get(key);
        rows.set(key, { term: a[0], code: a[1], type: a[2], number: a[3], name: a[4], hours: a[5], status: a[6], instructor: a[7], linked: a[8], meetings: a[9], seen: (old?.seen || 0) + 1 });
      }
    },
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

test('saves each section once; a second import only counts it again', async () => {
  const DB = fakeDB();
  assert.equal((await post(body, { DB })).status, 204);
  const n = DB.rows.size;
  assert.ok(n > 100);
  await post(body, { DB });
  assert.equal(DB.rows.size, n);
  assert.ok([...DB.rows.values()].every((r) => r.seen === 2));
});

test('no database: does nothing; other sites and junk are refused', async () => {
  assert.equal((await post(body, {})).status, 204);
  const DB = fakeDB();
  assert.equal((await post(body, { DB }, { origin: 'https://evil.example' })).status, 403);
  assert.equal((await post('{not json', { DB })).status, 400);
  assert.equal((await post('x'.repeat(300 * 1024), { DB })).status, 413);
  assert.equal(DB.rows.size, 0);
});
