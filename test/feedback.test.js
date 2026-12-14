// The feedback form (functions/api/feedback.js, lib/feedback.js) and the owner's replies
// (/api/stats/feedback): every field checked on the server, limits, Turnstile, only the sending
// browser sees its reply, and the dashboard never gets a browser id.
import { test, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { DatabaseSync } from 'node:sqlite';
import { onRequest as feedbackApi } from '../functions/api/feedback.js';
import { onRequest as statsPage } from '../functions/api/stats/[[path]].js';
import { cleanText, checkFeedback, checkUpdate, saveFeedback, listFeedback, MAX_TEXT, PER_HOUR, SECTIONS, REASONS } from '../lib/feedback.js';
import { SECTIONS as UI_SECTIONS, REASONS as UI_REASONS, sectionOf } from '../public/feedback.js';
import { resetLimits } from '../lib/guard.js';
import { resetAccessCerts } from '../lib/access.js';

beforeEach(() => { resetLimits(); resetAccessCerts(); });

function fakeDB() {
  const db = new DatabaseSync(':memory:');
  const stmt = (sql, args = []) => ({
    sql, args, bind: (...a) => stmt(sql, a),
    run: async () => ({ meta: { changes: Number(db.prepare(sql).run(...args).changes) } }),
    all: async () => ({ results: db.prepare(sql).all(...args) }),
    first: async () => db.prepare(sql).get(...args) ?? null,
  });
  return { db, prepare: (sql) => stmt(sql), async batch(list) { return list.map((s) => (/^\s*SELECT/i.test(s.sql) ? { results: db.prepare(s.sql).all(...s.args) } : (db.prepare(s.sql).run(...s.args), {}))); } };
}

const SITE = 'https://jadwal-iu.pages.dev';
const A = 'aaaaaaaa-0000-4000-8000-000000000001', B = 'bbbbbbbb-0000-4000-8000-000000000002';
const good = { do: 'send', anon: A, section: 'import', reason: 'bug', text: 'الاستيراد وقف عند الخطوة الثانية', page: '/import', lang: 'ar', mode: 'real', kind: 'phone' };
let ip = 0;
const call = (body, env, headers = {}) => feedbackApi({ env, request: new Request(SITE + '/api/feedback', {
  method: 'POST', headers: { origin: SITE, 'content-type': 'application/json', 'cf-connecting-ip': '10.0.0.' + (++ip % 200), ...headers },
  body: typeof body === 'string' ? body : JSON.stringify(body) }) });

test('the form and the server list the same sections and reasons', () => {
  assert.deepEqual(UI_SECTIONS, SECTIONS);
  assert.deepEqual(UI_REASONS, REASONS);
  assert.ok(SECTIONS.includes('site') && SECTIONS.includes('other') && REASONS.includes('other'));
  assert.equal(sectionOf('#/plan'), 'plan');
  assert.equal(sectionOf('#/privacy'), 'site');
  assert.equal(sectionOf(''), 'home');
});

test('text is cleaned: control, invisible and direction-override characters go, length is capped', () => {
  assert.equal(cleanText('  hello‮evil​  ', 100), 'helloevil');
  assert.equal(cleanText('a\r\n\r\n\r\n\r\nb\t\tc', 100), 'a\n\nb c');
  assert.equal(cleanText('<script>alert(1)</script>', 100), '<script>alert(1)</script>', 'kept as plain text; shown with textContent only');
  assert.equal(cleanText('x'.repeat(MAX_TEXT), MAX_TEXT).length, MAX_TEXT);
  assert.equal(cleanText('x'.repeat(MAX_TEXT + 1), MAX_TEXT), null);
  assert.equal(cleanText(42, 100), null);
  assert.equal(cleanText({ toString: () => 'x' }, 100), null);
  assert.equal(cleanText(undefined, 100), '');
});

test('every field is checked; anything extra is dropped', () => {
  assert.equal(checkFeedback(good).ok, true);
  const v = checkFeedback({ ...good, admin: true, status: 'done', reply: 'x', id: 9 }).value;
  assert.deepEqual(Object.keys(v).sort(), ['anon', 'kind', 'lang', 'mode', 'page', 'reason', 'section', 'text']);
  for (const [bad, error] of [
    [{ anon: 'Robert<script>' }, 'anon'], [{ anon: '' }, 'anon'], [{ section: 'admin' }, 'section'], [{ section: ['import'] }, 'section'],
    [{ reason: '__proto__' }, 'reason'], [{ text: 'x'.repeat(MAX_TEXT + 1) }, 'text'], [{ text: ['x'] }, 'text'],
    [{ reason: 'other', text: '' }, 'text-needed'], [{ section: 'other', text: ' a ' }, 'text-needed'],
  ]) assert.equal(checkFeedback({ ...good, ...bad }).error, error, JSON.stringify(bad));
  assert.equal(checkFeedback(null).ok, false);
  assert.equal(checkFeedback([good]).ok, false);
  const odd = checkFeedback({ ...good, page: 'javascript:alert(1)', lang: 'fr', mode: 'admin', kind: '<b>' }).value;
  assert.deepEqual([odd.page, odd.lang, odd.mode, odd.kind], ['/', 'ar', 'real', '']);
  assert.equal(checkFeedback({ ...good, text: '' }).ok, true, 'the description is optional');
});

test('requests: same site, JSON, small, well formed', async () => {
  const DB = fakeDB();
  assert.equal((await call(good, { DB }, { origin: 'https://evil.example' })).status, 403);
  assert.equal((await feedbackApi({ env: { DB }, request: new Request(SITE + '/api/feedback', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(good) }) })).status, 403, 'no Origin');
  assert.equal((await call(good, { DB }, { 'content-type': 'text/plain' })).status, 415, 'a plain form post');
  assert.equal((await call({ ...good, text: 'x'.repeat(9000) }, { DB })).status, 413);
  assert.equal((await call('{nope', { DB })).status, 400);
  assert.equal((await call({ ...good, do: 'drop' }, { DB })).status, 400);
  assert.equal((await feedbackApi({ env: { DB }, request: new Request(SITE + '/api/feedback') })).status, 405);
  assert.equal((await call({ ...good, section: 'x' }, { DB })).status, 400);
  const ok = await call(good, { DB });
  assert.equal(ok.status, 200);
  assert.deepEqual(await ok.json(), { ok: true });
  const row = DB.db.prepare('SELECT * FROM feedback').get();
  assert.equal(row.anon, A);
  assert.equal(row.text, good.text);
  assert.equal(row.status, 'new');
});

test('Turnstile: with the secret set, a note needs a token Cloudflare accepts', async () => {
  const DB = fakeDB();
  const env = { DB, TURNSTILE_SECRET: 's3cret' };
  const real = globalThis.fetch;
  let asked = 0;
  globalThis.fetch = async (url, init) => { asked++; return new Response(JSON.stringify({ success: init.body.get('response') === 'good-token' })); };
  try {
    assert.equal((await call(good, env)).status, 403, 'no token');
    assert.equal(asked, 0, 'an empty token is not even sent to Cloudflare');
    assert.equal((await call({ ...good, token: 'bad' }, env)).status, 403);
    assert.equal((await call({ ...good, token: 'good-token' }, env)).status, 200);
  } finally { globalThis.fetch = real; }
  assert.equal(DB.db.prepare('SELECT COUNT(*) AS n FROM feedback').get().n, 1);
});

test('limits: per minute in memory, per hour and day in the database; the same note twice is kept once', async () => {
  const DB = fakeDB();
  const now = Date.now();
  assert.equal(await saveFeedback(DB, checkFeedback(good).value, now), 'saved');
  assert.equal(await saveFeedback(DB, checkFeedback(good).value, now + 1), 'same');
  for (let i = 1; i < PER_HOUR; i++) assert.equal(await saveFeedback(DB, checkFeedback({ ...good, text: 'note ' + i }).value, now + i), 'saved');
  assert.equal(await saveFeedback(DB, checkFeedback({ ...good, text: 'one too many' }).value, now + 99), 'limit');
  assert.equal(await saveFeedback(DB, checkFeedback({ ...good, anon: B, text: 'someone else' }).value, now + 99), 'saved', 'another browser is not held back');
  assert.equal(await saveFeedback(DB, checkFeedback({ ...good, text: 'an hour later' }).value, now + 3600e3 + 1000), 'saved');
  // In memory: 3 a minute per browser.
  resetLimits();
  const DB2 = fakeDB();
  const codes = [];
  for (let i = 0; i < 4; i++) codes.push((await call({ ...good, text: 'n' + i }, { DB: DB2 }, { 'cf-connecting-ip': '10.9.9.9' })).status);
  assert.deepEqual(codes, [200, 200, 200, 429]);
});

const ACCESS_TEAM = 'jadwal.cloudflareaccess.com', AUD = 'aud-tag-1';
const keys = await crypto.subtle.generateKey({ name: 'RSASSA-PKCS1-v1_5', modulusLength: 2048, publicExponent: new Uint8Array([1, 0, 1]), hash: 'SHA-256' }, true, ['sign', 'verify']);
const pub = { ...(await crypto.subtle.exportKey('jwk', keys.publicKey)), kid: 'k1' };
const b64u = (x) => Buffer.from(typeof x === 'string' ? x : new Uint8Array(x)).toString('base64url');
async function token() {
  const head = b64u(JSON.stringify({ alg: 'RS256', kid: 'k1', typ: 'JWT' }));
  const body = b64u(JSON.stringify({ aud: [AUD], iss: `https://${ACCESS_TEAM}`, email: 'owner@example.com', exp: Math.floor(Date.now() / 1000) + 600 }));
  return `${head}.${body}.${b64u(await crypto.subtle.sign('RSASSA-PKCS1-v1_5', keys.privateKey, new TextEncoder().encode(head + '.' + body)))}`;
}
async function admin(DB, { method = 'GET', body, q = '', jwt, origin = SITE, path = 'feedback' } = {}) {
  const real = globalThis.fetch;
  globalThis.fetch = async (url) => (String(url) === `https://${ACCESS_TEAM}/cdn-cgi/access/certs` ? new Response(JSON.stringify({ keys: [pub] })) : new Response('no', { status: 404 }));
  try {
    const headers = { ...(jwt ? { 'cf-access-jwt-assertion': jwt } : {}), ...(method === 'POST' ? { 'content-type': 'application/json', ...(origin ? { origin } : {}) } : {}) };
    return await statsPage({ env: { DB, ACCESS_TEAM_DOMAIN: ACCESS_TEAM, ACCESS_AUD: AUD }, params: { path: path.split('/') },
      request: new Request(SITE + '/api/stats/' + path + q, { method, headers, body: body === undefined ? undefined : JSON.stringify(body) }) });
  } finally { globalThis.fetch = real; }
}

test('the owner: reads and replies only through Access; no browser id leaves; same-site posts only', async () => {
  const DB = fakeDB();
  await call(good, { DB });
  await call({ ...good, anon: B, section: 'site', reason: 'idea', text: 'وضع ليلي <img src=x onerror=alert(1)>' }, { DB });
  await call({ ...good, text: 'second from A' }, { DB });
  assert.equal((await admin(DB)).status, 404, 'no Access token');
  assert.equal((await admin(DB, { method: 'POST', body: { id: 1, reply: 'x' } })).status, 404, 'no Access token, post');
  assert.equal((await admin(DB, { method: 'PUT', jwt: await token() })).status, 404);
  assert.equal((await admin(DB, { method: 'POST', jwt: await token(), path: 'data', body: {} })).status, 404, 'only feedback takes posts');
  const jwt = await token();
  const res = await admin(DB, { jwt });
  assert.equal(res.status, 200);
  assert.match(res.headers.get('content-security-policy'), /default-src 'self'/);
  const text = await res.text();
  assert.ok(!text.includes(A) && !text.includes(B), 'no browser id in the answer');
  const list = JSON.parse(text);
  assert.equal(list.items.length, 3);
  assert.deepEqual(list.counts, { total: 3, fresh: 3, replied: 0 });
  const fromA = list.items.filter((x) => x.fromSender === 2);
  assert.equal(fromA.length, 2, 'two notes from the same browser are tied together');
  assert.equal(new Set(fromA.map((x) => x.sender)).size, 1);
  assert.equal(list.items.find((x) => x.reason === 'idea').text, 'وضع ليلي <img src=x onerror=alert(1)>', 'stored as text; the page shows it with textContent');
  // CSRF: another site, or no Origin, or a form post, is refused even with the Access cookie.
  assert.equal((await admin(DB, { method: 'POST', jwt, origin: 'https://evil.example', body: { id: 1, reply: 'hi' } })).status, 403);
  assert.equal((await admin(DB, { method: 'POST', jwt, origin: '', body: { id: 1, reply: 'hi' } })).status, 403);
  for (const bad of [{ id: '1', reply: 'x' }, { id: -1, reply: 'x' }, { id: 1 }, { id: 1, status: 'gone' }, { id: 1, reply: 'x'.repeat(1001) }, [1]]) {
    assert.equal((await admin(DB, { method: 'POST', jwt, body: bad })).status, 400, JSON.stringify(bad));
  }
  assert.equal((await admin(DB, { method: 'POST', jwt, body: { id: 999, reply: 'x' } })).status, 404);
  const idA = DB.db.prepare('SELECT id FROM feedback WHERE anon = ? ORDER BY id LIMIT 1').get(A).id;
  assert.equal((await admin(DB, { method: 'POST', jwt, body: { id: idA, reply: '  شكرًا، صلّحناها‮  ' } })).status, 200);
  const row = DB.db.prepare('SELECT * FROM feedback WHERE id = ?').get(idA);
  assert.equal(row.reply, 'شكرًا، صلّحناها');
  assert.equal(row.status, 'done', 'a reply marks it done');
  assert.ok(row.reply_ts > 0);
  assert.deepEqual((await (await admin(DB, { jwt, q: '?status=replied' })).json()).items.map((x) => x.id), [idA]);
  assert.equal((await (await admin(DB, { jwt, q: '?status=new' })).json()).items.length, 2);

  // The reply reaches browser A only, once.
  const inboxB = await (await call({ do: 'inbox', anon: B }, { DB })).json();
  assert.deepEqual(inboxB, { ok: true, replies: [] });
  const inboxA = await (await call({ do: 'inbox', anon: A }, { DB })).json();
  assert.equal(inboxA.replies.length, 1);
  assert.equal(inboxA.replies[0].reply, 'شكرًا، صلّحناها');
  assert.equal(inboxA.replies[0].text, good.text);
  assert.ok(!('anon' in inboxA.replies[0]));
  // B cannot mark A's reply as read.
  await call({ do: 'seen', anon: B, ids: [idA] }, { DB });
  assert.equal((await (await call({ do: 'inbox', anon: A }, { DB })).json()).replies.length, 1);
  await call({ do: 'seen', anon: A, ids: [idA, 'x', -3, 1.5] }, { DB });
  assert.equal((await (await call({ do: 'inbox', anon: A }, { DB })).json()).replies.length, 0);
  // A changed reply shows again.
  await new Promise((r) => setTimeout(r, 5));
  await admin(DB, { method: 'POST', jwt, body: { id: idA, reply: 'تحديث' } });
  assert.equal((await (await call({ do: 'inbox', anon: A }, { DB })).json()).replies[0].reply, 'تحديث');
  // Taken back: nothing to show.
  await admin(DB, { method: 'POST', jwt, body: { id: idA, reply: '' } });
  assert.equal((await (await call({ do: 'inbox', anon: A }, { DB })).json()).replies.length, 0);
  assert.equal((await call({ do: 'inbox', anon: 'nope' }, { DB })).status, 400);
  // Mark done and open again.
  await admin(DB, { method: 'POST', jwt, body: { id: idA, status: 'new' } });
  assert.equal(DB.db.prepare('SELECT status FROM feedback WHERE id = ?').get(idA).status, 'new');
  assert.equal(checkUpdate({ id: 1, status: 'done' }).status, 'done');
});

test('the dashboard list works before any browser has imported (no devices table yet)', async () => {
  const DB = fakeDB();
  await saveFeedback(DB, checkFeedback(good).value);
  DB.db.exec('DROP TABLE IF EXISTS devices');
  const out = await listFeedback(DB);
  assert.equal(out.items.length, 1);
  assert.equal(out.items[0].college, null);
});

test('the pages show feedback as text only, never as HTML', () => {
  for (const f of ['public/feedback.js', 'admin/public/feedback.js']) {
    const src = readFileSync(new URL('../' + f, import.meta.url), 'utf8');
    assert.ok(!/innerHTML|outerHTML|insertAdjacentHTML|document\.write/.test(src), f);
  }
});
