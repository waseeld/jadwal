// The section collector (functions/api/sections.js): keeps only the course table, never the
// student, refuses anything that is not one, and keeps each section once.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { DatabaseSync } from 'node:sqlite';
import { cleanSections, onRequestPost, onRequestGet } from '../functions/api/sections.js';
import { guessMajor } from '../lib/guess-major.js';
import { MAJORS } from '../lib/majors.js';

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
  assert.deepEqual(await (await onRequestGet({ env: { DB } })).json(), { db: true, table: 'sections', sections: 0, students: 0 });
  await post(body, { DB });
  assert.equal((await (await onRequestGet({ env: { DB } })).json()).sections, DB.rows().length);
});

test('usage: counted only when the browser asks, by college and major, never a student row', async () => {
  const DB = fakeDB();
  await post(body, { DB });
  await post({ ...body, count: true }, { DB });
  await post({ ...body, count: true }, { DB });
  const rows = DB.db.prepare('SELECT * FROM usage').all();
  assert.equal(rows.length, 1);
  assert.deepEqual(Object.keys(rows[0]).sort(), ['college', 'day', 'major', 'students', 'term']);
  assert.equal(rows[0].college, 'الشريعة');
  assert.equal(rows[0].major, 'الشريعة');
  assert.equal(rows[0].students, 2);
  assert.equal((await (await onRequestGet({ env: { DB } })).json()).students, 2);
});

test('the major is told from the courses, and left unknown when it cannot be', () => {
  assert.deepEqual(guessMajor(sample.courses.map((c) => c.code)), { college: 'الشريعة', major: 'الشريعة' });
  for (const m of MAJORS) {
    const g = guessMajor(m.codes.slice(0, 10));
    assert.ok(g.major === m.major || g.major === 'غير معروف', m.major);
    assert.ok(g.college === m.college || g.college === 'غير معروف', m.college);
  }
  assert.deepEqual(guessMajor(['xyz 1', 'abc 2']), { college: 'غير معروف', major: 'غير معروف' });
  assert.deepEqual(guessMajor([]), { college: 'غير معروف', major: 'غير معروف' });
});

test('events: only checked fields, times moved onto the server clock, junk dropped', async () => {
  const { cleanEvents } = await import('../functions/api/events.js');
  const now = 1_800_000_000_000;
  const c = cleanEvents({ anon: '1b4e28ba-2fa1-11d2-883f-0016d3cca427', mode: 'real', now: now - 5000, name: 'x', events: [
    { at: now - 6000, visit: 'abc-1|123', type: 'click', page: '/plan', target: '  حفظ   صورة ', studentId: '4401' },
    { at: now - 6000, visit: 'abc-1', type: 'hack', page: '/plan' },
    { at: now - 6000, visit: 'abc-1', type: 'view', page: 'javascript:x' },
  ] }, now);
  assert.equal(c.events.length, 1);
  assert.deepEqual(c.events[0], { visit: 'abc-1', ts: now - 1000, type: 'click', page: '/plan', target: 'حفظ صورة', n: null, ms: null });
  assert.equal(cleanEvents({ anon: 'Robert<script>', mode: 'real', now, events: [] }, now), null);
  assert.equal(cleanEvents({ anon: '1b4e28ba-2fa1', mode: 'live', now, events: [] }, now), null);
});

test('stats page: needs the key; shows users by college and major, pages, clicks and time', async () => {
  const { onRequestPost: postEvents } = await import('../functions/api/events.js');
  const { onRequestGet: statsPage } = await import('../functions/api/stats.js');
  const DB = fakeDB();
  const anon = '1b4e28ba-2fa1-11d2-883f-0016d3cca427';
  await post({ ...body, count: true, anon }, { DB });
  const now = Date.now();
  const ev = (type, page, extra = {}) => ({ at: now - 1000, visit: 'v1', type, page, target: '', ...extra });
  const res = await postEvents({ env: { DB }, request: new Request('https://x.dev/api/events', { method: 'POST', body: JSON.stringify({ anon, mode: 'real', now, events: [
    ev('view', '/'), ev('time', '/', { ms: 12000 }), ev('view', '/plan'), ev('click', '/plan', { target: 'اعرض أفضل الجداول' }), ev('search', '/plan', { n: 20, ms: 900 })] }) }) });
  assert.equal(res.status, 204);
  const stored = DB.db.prepare('SELECT * FROM visits').all();
  assert.equal(stored.length, 1, 'a whole batch is one row');
  assert.equal(stored[0].anon, anon, 'tied to the same browser id');
  assert.equal(JSON.parse(stored[0].events).length, 5);
  assert.equal((await statsPage({ env: { DB, STATS_KEY: 'k1' }, request: new Request('https://x.dev/api/stats?key=nope') })).status, 404);
  assert.equal((await statsPage({ env: { DB }, request: new Request('https://x.dev/api/stats?key=') })).status, 404);
  const html = await (await statsPage({ env: { DB, STATS_KEY: 'k1' }, request: new Request('https://x.dev/api/stats?key=k1') })).text();
  for (const s of ['الشريعة', 'اعرض أفضل الجداول', 'الرغبات', '12 ث']) assert.ok(html.includes(s), s);
  assert.ok(!html.includes(anon), 'no browser id on the page');
});

test('stats tables dropped by hand come back on the next request', async () => {
  const { onRequestPost: postEvents } = await import('../functions/api/events.js');
  const DB = fakeDB();
  const anon = '1b4e28ba-2fa1-11d2-883f-0016d3cca427';
  const send = () => postEvents({ env: { DB }, request: new Request('https://x.dev/api/events', { method: 'POST', body: JSON.stringify({ anon, mode: 'real', now: Date.now(), events: [{ at: Date.now(), visit: 'v1', type: 'view', page: '/' }] }) }) });
  assert.equal((await send()).status, 204);
  DB.db.exec('DROP TABLE visits; DROP TABLE devices; DROP TABLE usage');
  assert.equal((await send()).status, 204);
  assert.equal(DB.db.prepare('SELECT COUNT(*) AS n FROM visits').get().n, 1);
  assert.equal((await post({ ...body, count: true, anon }, { DB })).status, 204);
  assert.equal(DB.db.prepare('SELECT COUNT(*) AS n FROM devices').get().n, 1);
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

test('college and major come from the page header when the bookmark sends them', async () => {
  const { parseHTML } = await import('linkedom');
  const { grabContext } = await import('../public/import/pagegrab.js');
  const { document } = parseHTML(`<html><body><form id="StudentForm">
    <span id="StudentForm:studNameText">اسم الطالب</span><span id="StudentForm:studNoText">رقم الطالب</span><span id="StudentForm:studNo">441234567</span>
    <span id="StudentForm:facName">الكلية</span><span id="StudentForm:facNameText"> الحاسب الآلي ونظم المعلومات </span>
    <span id="StudentForm:majorNameText">التخصص</span><span id="StudentForm:majorName">علم البيانات</span>
    <span id="StudentForm:mobile">رقم الجوال</span><span id="StudentForm:mobileText">966500000000</span></form>
    <form id="myForm"><span class="fontText">مقر التسجيل</span><span class="fontTextMain">الرئيسي</span></form></body></html>`);
  const ctx = grabContext(document);
  assert.deepEqual(ctx, { college: 'الحاسب الآلي ونظم المعلومات', major: 'علم البيانات', campus: 'الرئيسي' });
  assert.ok(!JSON.stringify(ctx).includes('441234567') && !JSON.stringify(ctx).includes('اسم الطالب'));
  // A label that is not where it should be: that value is not trusted.
  document.getElementById('StudentForm:majorNameText').textContent = 'رقم';
  assert.equal(grabContext(document).major, undefined);

  const DB = fakeDB();
  const anon = '1b4e28ba-2fa1-11d2-883f-0016d3cca427';
  await post({ ...body, count: true, anon, who: ctx }, { DB });
  const d = DB.db.prepare('SELECT * FROM devices').get();
  assert.deepEqual([d.college, d.major, d.campus, d.source], ['الحاسب الآلي ونظم المعلومات', 'علم البيانات', 'الرئيسي', 'page']);
  assert.equal(DB.db.prepare('SELECT major FROM usage').get().major, 'علم البيانات');
  // Junk in place of a major (a number, markup): told from the courses instead.
  await post({ ...body, anon, who: { college: '<b>x</b>', major: '441234567' } }, { DB });
  const g = DB.db.prepare('SELECT * FROM devices').get();
  assert.deepEqual([g.college, g.major, g.source], ['الشريعة', 'الشريعة', 'guess']);
});

test('an old devices table gets the new columns', async () => {
  const DB = fakeDB();
  DB.db.exec("CREATE TABLE devices (anon TEXT PRIMARY KEY, college TEXT NOT NULL, major TEXT NOT NULL, first_seen TEXT NOT NULL, last_seen TEXT NOT NULL, imports INTEGER NOT NULL DEFAULT 1)");
  await post({ ...body, anon: '1b4e28ba-2fa1-11d2-883f-0016d3cca427', who: { college: 'الشريعة', major: 'الشريعة' } }, { DB });
  assert.equal(DB.db.prepare('SELECT source FROM devices').get().source, 'page');
});

test('everything is tied to the browser id: one devices row, one row per visit, its courses', async () => {
  const { onRequestPost: postEvents } = await import('../functions/api/events.js');
  const DB = fakeDB();
  const anon = '1b4e28ba-2fa1-11d2-883f-0016d3cca427';
  const send = (visit, type) => postEvents({ env: { DB }, request: new Request('https://x.dev/api/events', { method: 'POST', body: JSON.stringify({ anon, mode: 'real', now: Date.now(), events: [{ at: Date.now(), visit, type, page: '/' }] }) }) });
  await send('v1', 'view'); await send('v1', 'click'); await send('v1', 'time'); await send('v2', 'view');
  const visits = DB.db.prepare('SELECT visit, events FROM visits ORDER BY visit').all();
  assert.deepEqual(visits.map((v) => [v.visit, JSON.parse(v.events).map((e) => e.type)]), [['v1', ['view', 'click', 'time']], ['v2', ['view']]]);
  await post({ ...body, anon, who: { college: 'الشريعة', major: 'الشريعة', campus: 'الرئيسي' } }, { DB });
  await post({ ...body, anon, courses: body.courses.slice(0, 3) }, { DB });
  assert.equal(DB.db.prepare('SELECT COUNT(*) AS n FROM devices').get().n, 1, 'one row per browser');
  assert.equal(DB.db.prepare('SELECT COUNT(*) AS n FROM device_courses').get().n, 3, 'the newest import only');
  const s = DB.db.prepare('SELECT * FROM students').get();
  assert.deepEqual([s.anon, s.visits, s.events, s.courses, s.imports], [anon, 2, 4, 3, 2]);
});

test('student key: the number never leaves the page; the same student on two devices counts once', async () => {
  const { parseHTML } = await import('linkedom');
  const { grabStudentKey } = await import('../public/import/pagegrab.js');
  const { studentKey } = await import('../functions/api/sections.js');
  const { onRequestGet: statsPage } = await import('../functions/api/stats.js');
  const { onRequestPost: postEvents } = await import('../functions/api/events.js');
  const page = (no, label = 'رقم الطالب') => parseHTML(`<form id="StudentForm"><span id="StudentForm:studNoText">${label}</span><span id="StudentForm:studNo">${no}</span></form>`).document;
  const sk = await grabStudentKey(page('441234567'));
  assert.match(sk, /^[0-9a-f]{64}$/);
  assert.ok(!sk.includes('441234567'));
  assert.equal(await grabStudentKey(page('٤٤١٢٣٤٥٦٧')), sk, 'Arabic digits give the same key');
  assert.equal(await grabStudentKey(page('441234567', 'الجوال')), null, 'wrong label: nothing');
  assert.equal(await studentKey(sk, ''), '', 'no secret: no key kept');
  const k1 = await studentKey(sk, 's1');
  assert.match(k1, /^[0-9a-f]{32}$/);
  assert.notEqual(k1, await studentKey(sk, 's2'), 'depends on the secret');

  const DB = fakeDB();
  const env = { DB, STUDENT_SECRET: 's1', STATS_KEY: 'k' };
  const phone = '1b4e28ba-2fa1-11d2-883f-0016d3cca427', laptop = '2c5f39cb-3fa1-11d2-883f-0016d3cca428', other = '3d6f39cb-3fa1-11d2-883f-0016d3cca429';
  const imp = (anon, extra = {}) => onRequestPost({ env, request: new Request('https://x.dev/api/sections', { method: 'POST', body: JSON.stringify({ ...body, anon, who: { college: 'الشريعة', major: 'الشريعة' }, ...extra }) }) });
  await imp(phone, { sk }); await imp(laptop, { sk }); await imp(other);
  await imp(phone); // an old bookmark later on the same phone keeps its key
  const rows = DB.db.prepare('SELECT anon, student FROM devices ORDER BY anon').all();
  assert.equal(rows.find((r) => r.anon === phone).student, k1);
  assert.equal(rows.find((r) => r.anon === laptop).student, k1);
  assert.equal(rows.find((r) => r.anon === other).student, '');
  assert.ok(!JSON.stringify(DB.db.prepare('SELECT * FROM devices').all()).includes(sk), 'the browser hash is not stored');
  assert.equal(DB.db.prepare('SELECT COUNT(DISTINCT person) AS n FROM students').get().n, 2);
  for (const anon of [phone, laptop, other]) {
    await postEvents({ env, request: new Request('https://x.dev/api/events', { method: 'POST', body: JSON.stringify({ anon, mode: 'real', now: Date.now(), events: [{ at: Date.now(), visit: 'v-' + anon.slice(0, 4), type: 'view', page: '/' }] }) }) });
  }
  const html = await (await statsPage({ env, request: new Request('https://x.dev/api/stats?key=k') })).text();
  assert.match(html, /<b>2<\/b>مستخدم/);
  assert.match(html, /<b>3<\/b>زيارة/);
});
