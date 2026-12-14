// The section collector (functions/api/sections.js): keeps only the course table, never the
// student, refuses anything that is not one, and keeps each section once.
import { test, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { DatabaseSync } from 'node:sqlite';
import { cleanSections, onRequestPost, onRequestGet } from '../functions/api/sections.js';
import { guessMajor } from '../lib/guess-major.js';
import { MAJORS } from '../lib/majors.js';
import { resetLimits } from '../lib/guard.js';
import { resetAccessCerts } from '../lib/access.js';

beforeEach(() => { resetLimits(); resetAccessCerts(); });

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
      // Like D1: each statement gives its rows back (the dashboard reads in one batch).
      try { const out = list.map((s) => (/^\s*(WITH|SELECT)\b/i.test(s.sql) ? { results: db.prepare(s.sql).all(...s.args), meta: { rows_read: 0 } } : (db.prepare(s.sql).run(...s.args), {}))); db.exec('COMMIT'); return out; } catch (e) { db.exec('ROLLBACK'); throw e; }
    },
    rows: (code) => db.prepare('SELECT * FROM sections' + (code ? ' WHERE code = ?' : '') + ' ORDER BY code, type, number').all(...(code ? [code] : [])),
  };
}
// Two different students (browser ids): a version is shown only once 2 students sent the same one.
const A1 = 'aaaaaaaa-0000-4000-8000-000000000001', A2 = 'aaaaaaaa-0000-4000-8000-000000000002', A3 = 'aaaaaaaa-0000-4000-8000-000000000003';
const post = (b, env, headers = {}) => onRequestPost({ env, request: new Request('https://jadwal-iu.pages.dev/api/sections', { method: 'POST', headers: { origin: 'https://jadwal-iu.pages.dev', ...headers },
  body: typeof b === 'string' ? b : JSON.stringify({ anon: A1, ...b }) }) });
const both = async (b, env) => { await post({ ...b, anon: A1 }, env); return post({ ...b, anon: A2 }, env); };

// Cloudflare Access for the stats page: a real RS256 token, checked against a stubbed certs list.
const TEAM = 'jadwal.cloudflareaccess.com', AUD = 'aud-tag-1';
const ACCESS = { ACCESS_TEAM_DOMAIN: TEAM, ACCESS_AUD: AUD };
const accessKeys = await crypto.subtle.generateKey({ name: 'RSASSA-PKCS1-v1_5', modulusLength: 2048, publicExponent: new Uint8Array([1, 0, 1]), hash: 'SHA-256' }, true, ['sign', 'verify']);
const pub = { ...(await crypto.subtle.exportKey('jwk', accessKeys.publicKey)), kid: 'k1' };
const b64u = (x) => Buffer.from(typeof x === 'string' ? x : new Uint8Array(x)).toString('base64url');
async function accessToken(claims = {}) {
  const head = b64u(JSON.stringify({ alg: 'RS256', kid: 'k1', typ: 'JWT' }));
  const body = b64u(JSON.stringify({ aud: [AUD], iss: `https://${TEAM}`, email: 'owner@example.com', exp: Math.floor(Date.now() / 1000) + 600, ...claims }));
  return `${head}.${body}.${b64u(await crypto.subtle.sign('RSASSA-PKCS1-v1_5', accessKeys.privateKey, new TextEncoder().encode(head + '.' + body)))}`;
}
async function withFetch(fn, handler) {
  const real = globalThis.fetch;
  globalThis.fetch = async (url, init) => handler(String(url), init);
  try { return await fn(); } finally { globalThis.fetch = real; }
}
const certsFetch = (url) => (url === `https://${TEAM}/cdn-cgi/access/certs` ? new Response(JSON.stringify({ keys: [pub] })) : new Response('no', { status: 404 }));
// The dashboard's function (functions/api/stats/[[path]].js): path '' is the page, 'data' the numbers.
const statsAs = async (statsPage, env, token, path = 'data', q = '', method = 'GET') => withFetch(() => statsPage({ env: { ...ACCESS, ...env }, params: path ? { path: path.split('/') } : {},
  request: new Request('https://x.dev/api/stats' + (path ? '/' + path : '') + q, { method, headers: token ? { 'cf-access-jwt-assertion': token } : {} }) }), certsFetch);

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

test('one student alone shows nothing; two students with the same sections do', async () => {
  const DB = fakeDB();
  assert.equal((await post(body, { DB })).status, 204);
  assert.equal(DB.rows().length, 0, 'one student: kept as a version, not shown');
  assert.equal(DB.db.prepare('SELECT COUNT(*) AS n FROM section_versions').get().n, sample.courses.length);
  await post(body, { DB }); // the same student again is still one student
  assert.equal(DB.rows().length, 0);
  await post({ ...body, anon: A2 }, { DB });
  const first = DB.rows();
  assert.equal(first.length, sample.courses.reduce((n, x) => n + x.sections.length, 0));
  assert.ok(DB.db.prepare('SELECT accepted FROM section_versions').all().every((v) => v.accepted), 'marked as shown');
});

test('the same import again writes nothing on the same day', async () => {
  const DB = fakeDB();
  await both(body, { DB });
  const first = DB.rows();
  await post({ ...body, anon: A3 }, { DB });
  const again = DB.rows();
  assert.equal(again.length, first.length);
  assert.ok(again.every((r) => r.seen === 1), 'seen counts days, at most one write a day');
  assert.deepEqual(again.map((r) => r.meetings), first.map((r) => r.meetings));
});

test('a changed course is replaced only when two students send the same change; the old one is kept', async () => {
  const DB = fakeDB();
  await both(body, { DB });
  const code = sample.courses[0].code, other = sample.courses[1].code;
  const next = structuredClone(body);
  const c = next.courses[0];
  c.sections[0].meetings = [{ day: 2, start: 660, end: 780, room: '101' }]; // a new time
  const gone = c.sections.pop(); // and a section no longer offered
  await post({ ...next, anon: A3 }, { DB });
  assert.equal(DB.rows(code).length, c.sections.length + 1, 'one student: the shown sections stay');
  await post({ ...next, anon: A1 }, { DB });
  const rows = DB.rows(code);
  assert.equal(rows.length, c.sections.length, 'the old set is gone');
  assert.ok(!rows.some((r) => r.number === gone.number && r.type === gone.type));
  assert.deepEqual(JSON.parse(rows.find((r) => r.number === c.sections[0].number && r.type === c.sections[0].type).meetings), c.sections[0].meetings);
  assert.ok(rows.every((r) => r.seen === 1), 'new rows start again');
  assert.ok(DB.rows(other).length > 0, 'an unchanged course stays');
  const versions = DB.db.prepare('SELECT * FROM section_versions WHERE code = ? ORDER BY first_seen').all(code);
  assert.equal(versions.length, 2, 'both versions kept');
  assert.equal(versions.filter((v) => v.replaced).length, 1, 'the old one is marked replaced, not deleted');
  assert.ok(JSON.parse(versions.find((v) => v.replaced).rows).some((r) => r.number === gone.number && r.type === gone.type));
});

test('a fake version from one browser, sent many times, never reaches anyone', async () => {
  const DB = fakeDB();
  await both(body, { DB });
  const fake = structuredClone(body);
  fake.courses[0].sections = [fake.courses[0].sections[0]];
  for (let i = 0; i < 4; i++) await post({ ...fake, anon: A3 }, { DB });
  assert.equal(DB.rows(sample.courses[0].code).length, sample.courses[0].sections.length);
});

test('too many sections in one request: refused', () => {
  const big = { term: '1448-2', courses: Array.from({ length: 3 }, (_, i) => ({ code: 'فقه ' + (100 + i), name: 'x', sections: Array.from({ length: 101 }, (_, j) => ({ number: String(j + 1), type: 'theory', status: 'open', meetings: [] })) })) };
  assert.equal(cleanSections(big), null);
  big.courses[2].sections.length = 98;
  assert.ok(cleanSections(big));
});

test('rate limits: 5 a minute per browser; refused imports are just not saved', async () => {
  const DB = fakeDB();
  for (let i = 0; i < 5; i++) assert.equal((await post(body, { DB })).status, 204);
  assert.equal((await post(body, { DB })).status, 429);
  assert.equal((await post({ ...body, anon: A2 }, { DB })).status, 204, 'another browser on the same network is fine');
});

test('Turnstile on: writes need a pass for their own browser id', async () => {
  const { onRequestPost: passPost } = await import('../functions/api/pass.js');
  const { onRequestPost: postEvents } = await import('../functions/api/events.js');
  const DB = fakeDB();
  const env = { DB, TURNSTILE_SECRET: 'ts-secret' };
  const askPass = (anon, token) => withFetch(() => passPost({ env, request: new Request('https://x.dev/api/pass', { method: 'POST', body: JSON.stringify({ anon, token }) }) }),
    async (url, init) => { assert.equal(url, 'https://challenges.cloudflare.com/turnstile/v0/siteverify'); assert.equal(init.body.get('secret'), 'ts-secret'); return new Response(JSON.stringify({ success: init.body.get('response') === 'good' })); });
  assert.equal((await askPass(A1, 'bad')).status, 403);
  const p1 = await (await askPass(A1, 'good')).json();
  const p2 = await (await askPass(A2, 'good')).json();
  assert.match(p1.pass, /^\d{13}\.[0-9a-f]{64}$/);
  assert.equal((await post(body, env)).status, 401, 'no pass');
  assert.equal((await post({ ...body, anon: A2, pass: p1.pass }, env)).status, 401, 'another browser\'s pass');
  assert.equal((await post({ ...body, pass: p1.pass }, env)).status, 204);
  assert.equal((await post({ ...body, anon: A2, pass: p2.pass }, env)).status, 204);
  assert.equal(DB.rows().length, sample.courses.reduce((n, x) => n + x.sections.length, 0));
  const ev = (pass) => postEvents({ env, request: new Request('https://x.dev/api/events', { method: 'POST', body: JSON.stringify({ anon: A1, mode: 'real', now: Date.now(), pass, events: [{ at: Date.now(), visit: 'v1', type: 'view', page: '/' }] }) }) });
  assert.equal((await ev('')).status, 401);
  assert.equal((await ev(p1.pass)).status, 204);
  assert.equal((await passPost({ env: { DB }, request: new Request('https://x.dev/api/pass', { method: 'POST', body: '{}' }) })).status, 200, 'off without the secret');
});

test('a student who sees only some courses leaves the others alone', async () => {
  const DB = fakeDB();
  await both(body, { DB });
  await both({ term: body.term, courses: [body.courses[2]] }, { DB });
  assert.equal(DB.rows().length, sample.courses.reduce((n, x) => n + x.sections.length, 0));
});

test('a section is unique: the database refuses a second copy', async () => {
  const DB = fakeDB();
  await both(body, { DB });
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
  await both(body, { DB });
  assert.equal((await (await onRequestGet({ env: { DB } })).json()).sections, DB.rows().length);
});

test('the check page gives no database details when it fails', async () => {
  const DB = { prepare: () => { throw new Error('D1_ERROR: secret detail'); }, batch: async () => { throw new Error('D1_ERROR: secret detail'); } };
  const real = console.error; console.error = () => {};
  try {
    const r = await onRequestGet({ env: { DB } });
    assert.equal(r.status, 500);
    assert.deepEqual(await r.json(), { db: true, error: 'unavailable' });
  } finally { console.error = real; }
});

test('usage: counted only when the browser asks, once per browser and term, never a student row', async () => {
  const DB = fakeDB();
  await post({ ...body, count: true }, { DB });
  await post({ ...body, count: true }, { DB }); // the same browser again: not counted again
  await post({ ...body, anon: A2, count: true }, { DB });
  await post({ ...body, anon: A3 }, { DB }); // did not ask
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

test('dashboard: needs Cloudflare Access for the page, its files and the numbers; counts only', async () => {
  const { onRequestPost: postEvents } = await import('../functions/api/events.js');
  const { onRequest: statsPage } = await import('../functions/api/stats/[[path]].js');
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
  assert.equal((await statsAs(statsPage, { DB }, '')).status, 404, 'no Access token');
  const [h0, , sig] = (await accessToken()).split('.');
  const forged = `${h0}.${(await accessToken({ email: 'someone@else.com' })).split('.')[1]}.${sig}`;
  assert.equal((await statsAs(statsPage, { DB }, forged)).status, 404, 'a changed token fails the signature');
  assert.equal((await statsAs(statsPage, { DB }, await accessToken({ aud: ['other-app'] }))).status, 404, 'another Access application');
  assert.equal((await statsAs(statsPage, { DB, ACCESS_AUD: 'first-app, other-app' }, await accessToken({ aud: ['other-app'] }))).status, 200, 'several AUD tags, comma separated');
  assert.equal((await statsAs(statsPage, { DB }, await accessToken({ exp: Math.floor(Date.now() / 1000) - 5 }))).status, 404, 'expired');
  assert.equal((await statsPage({ env: { DB }, params: { path: ['data'] }, request: new Request('https://x.dev/api/stats/data', { headers: { 'cf-access-jwt-assertion': await accessToken() } }) })).status, 404, 'Access not set up: closed');
  const res2 = await statsAs(statsPage, { DB }, await accessToken(), 'data', '?term=x');
  assert.equal(res2.status, 200);
  assert.equal(res2.headers.get('cache-control'), 'no-store');
  assert.match(res2.headers.get('content-security-policy'), /script-src 'self';/);
  const text = await res2.text();
  const data = JSON.parse(text);
  assert.equal(data.totals.people, 1);
  for (const s of ['الشريعة', 'اعرض أفضل الجداول', '/plan']) assert.ok(text.includes(s), s);
  assert.ok(!text.includes(anon), 'no browser id in the numbers');

  // The page and its two files come from the static files (dist/api/stats/), only after Access.
  const asked = [];
  const ASSETS = { fetch: async (req) => { asked.push(new URL(req.url).pathname); return new Response('file ' + new URL(req.url).pathname, { headers: { 'content-type': 'text/html' } }); } };
  const tok = await accessToken();
  for (const [path, file] of [['', '/api/stats/'], ['app.js', '/api/stats/app.js'], ['app.css', '/api/stats/app.css']]) {
    const r = await statsAs(statsPage, { DB, ASSETS }, tok, path);
    assert.equal(r.status, 200, path);
    assert.equal(await r.text(), 'file ' + file);
    assert.equal(r.headers.get('x-robots-tag'), 'noindex, nofollow');
  }
  for (const path of ['index.html', 'app.js.map', '../config.json', 'data/x']) assert.equal((await statsAs(statsPage, { DB, ASSETS }, tok, path)).status, 404, path);
  assert.equal((await statsAs(statsPage, { DB, ASSETS }, tok, 'data', '', 'POST')).status, 404, 'read only');
  asked.length = 0;
  for (const path of ['', 'app.js', 'app.css']) assert.equal((await statsAs(statsPage, { DB, ASSETS }, '', path)).status, 404, 'no token: ' + path);
  assert.deepEqual(asked, [], 'no file is read without a good token');
  const missing = { fetch: async () => new Response('no', { status: 404 }) };
  assert.equal((await statsAs(statsPage, { DB, ASSETS: missing }, tok, '')).status, 404);
  assert.equal((await statsAs(statsPage, {}, tok, 'data')).status, 503, 'no database');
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
  const one = await (await ask(`term=1448-2&codes=${encodeURIComponent(sample.courses[0].code)}`)).json();
  assert.deepEqual(one.courses, [], 'one student\'s version is not given to others');
  await post({ ...body, anon: A2 }, { DB });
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
  const { onRequest: statsPage } = await import('../functions/api/stats/[[path]].js');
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
  const env = { DB, STUDENT_SECRET: 's1' };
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
  const { totals } = await (await statsAs(statsPage, env, await accessToken())).json();
  assert.equal(totals.people, 2, 'the same student on two devices counts once');
  assert.equal(totals.visits, 3);
});

test('a visit row stops growing at 500 events', async () => {
  const { onRequestPost: postEvents, MAX_VISIT_EVENTS } = await import('../functions/api/events.js');
  const DB = fakeDB();
  const send = (anon, n) => postEvents({ env: { DB }, request: new Request('https://x.dev/api/events', { method: 'POST', body: JSON.stringify({ anon, mode: 'real', now: Date.now(),
    events: Array.from({ length: n }, () => ({ at: Date.now(), visit: 'v1', type: 'click', page: '/', target: 'x' })) }) }) });
  assert.equal((await send(A1, 200)).status, 204);
  assert.equal((await send(A1, 200)).status, 204);
  assert.equal((await send(A1, 200)).status, 204); // would pass 500: not kept
  assert.equal((await send(A1, 100)).status, 204); // exactly 500: kept
  assert.equal(JSON.parse(DB.db.prepare('SELECT events FROM visits').get().events).length, MAX_VISIT_EVENTS);
  assert.equal((await send(A2, 201)).status, 400, 'at most 200 a batch');
});

test('an old visits table with several rows per visit is merged into one row per visit', async () => {
  const { onRequestPost: postEvents } = await import('../functions/api/events.js');
  const DB = fakeDB();
  DB.db.exec(`CREATE TABLE visits (id INTEGER PRIMARY KEY AUTOINCREMENT, anon TEXT NOT NULL, visit TEXT NOT NULL, mode TEXT NOT NULL,
    day TEXT NOT NULL, first_ts INTEGER NOT NULL, last_ts INTEGER NOT NULL, events TEXT NOT NULL)`);
  const row = DB.db.prepare('INSERT INTO visits (anon, visit, mode, day, first_ts, last_ts, events) VALUES (?, ?, ?, ?, ?, ?, ?)');
  const e = (ts, type) => JSON.stringify([{ ts, type, page: '/' }]);
  row.run(A1, 'v1', 'real', '2026-12-14', 100, 100, e(100, 'view'));
  row.run(A1, 'v1', 'real', '2026-12-14', 200, 300, JSON.stringify([{ ts: 200, type: 'click', page: '/' }, { ts: 300, type: 'time', page: '/' }]));
  row.run(A1, 'v2', 'real', '2026-12-14', 150, 150, e(150, 'view'));
  row.run(A1, 'v1', 'real', '2026-12-14', 400, 400, e(400, 'search'));
  const now = Date.now();
  assert.equal((await postEvents({ env: { DB }, request: new Request('https://x.dev/api/events', { method: 'POST', body: JSON.stringify({ anon: A1, mode: 'real', now, events: [{ at: now, visit: 'v1', type: 'import', page: '/import' }] }) }) })).status, 204);
  const rows = DB.db.prepare('SELECT visit, first_ts, last_ts, events FROM visits ORDER BY visit').all();
  assert.deepEqual(rows.map((r) => r.visit), ['v1', 'v2'], 'one row per visit');
  const v1 = rows[0];
  assert.deepEqual(JSON.parse(v1.events).map((x) => x.type), ['view', 'click', 'time', 'search', 'import'], 'events kept, in order, and the new batch added to the same row');
  assert.equal(v1.first_ts, 100);
  assert.ok(DB.db.prepare("SELECT 1 FROM sqlite_master WHERE type = 'index' AND name = 'visits_one'").get(), 'the unique index now exists');
  assert.equal(DB.db.prepare('SELECT visits FROM students').all().length, 0); // no devices row: the view still works
});
