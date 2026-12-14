// The static site: settings checks, the build (bookmark, service worker, obfuscated engine) and
// the search on the device giving the same answer as the plain engine.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, rmSync, existsSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import vm from 'node:vm';
import { cleanInput } from '../public/engine/clean.js';
import { solve, defaultPrefs } from '../public/engine/solve.js';
import { build, siteConfig } from '../tools/build.mjs';
import { randomCase } from './helpers.js';

test('cleanInput drops bad data and keeps limits', () => {
  assert.equal(cleanInput({ courses: 'x' }), null);
  assert.equal(cleanInput({ courses: [{ code: 'A', sections: [{ meetings: [{ day: 6, start: 1, end: 2 }] }] }] }), null);
  const ok = cleanInput({ courses: [{ code: 'A', hours: 3, extra: 'x', sections: [{ number: '1', status: 'open', meetings: [{ day: 1, start: 480, end: 530 }] }] }], prefs: { targetHours: 99, lunch: { on: true, minutes: 45 } } });
  assert.equal(ok.prefs.targetHours, 16);
  assert.equal(ok.prefs.lunch.minutes, 30);
  assert.equal(ok.courses[0].extra, undefined);
});

test('donation accounts from site.config.json: IBAN checked, optional phone number, QR only when the image exists', () => {
  const warn = console.warn; console.warn = () => {};
  const c = siteConfig({ term: '1448-2', accountName: 'Owner', registration: 'weird', accounts: [
    { bank: 'stcpay', number: '0500000000' },
    { bank: 'stcbank', iban: 'SA03 8000 0000 6080 1016 7519', number: '05 0000 0000' }, { bank: 'snb', iban: 'bad' },
    { bank: 'weird', iban: 'SA0380000000608010167519', qr: '/banks/missing.png' }, { bank: 'barq', iban: 'SA0380000000608010167519', qr: '/icon.svg' },
    { bank: 'alrajhi', iban: 'SA0380000000608010167519', qr: '/banks/alrajhi.png' }] });
  console.warn = warn;
  assert.deepEqual(c.accounts.map((a) => [a.id, a.kind]), [['stcpay', 'stc'], ['stcbank', 'bank'], ['other', 'bank'], ['barq', 'wallet'], ['alrajhi', 'bank']]);
  assert.equal(c.accounts[1].iban, 'SA0380000000608010167519');
  assert.equal(c.accounts[1].number, '0500000000');
  assert.equal(c.accounts[1].holder, 'Owner');
  assert.equal(c.accounts[2].qr, '', 'no image file: no QR');
  assert.equal(c.accounts[3].qr, '', 'only images in /banks/');
  assert.equal(c.accounts[4].qr, '/banks/alrajhi.png');
  assert.equal(c.registration, 'soon');
  assert.equal(c.term, '1448-2');
  assert.equal(siteConfig({ community: 'https://chat.whatsapp.com/AbC123xyz' }).community, 'https://chat.whatsapp.com/AbC123xyz');
  assert.equal(siteConfig({ community: 'https://evil.example/x' }).community, '', 'only WhatsApp invite links');
});

test('build: static files only, bookmark without a fixed address, service worker, no source maps', async () => {
  const out = mkdtempSync(join(tmpdir(), 'jadwal-build-'));
  try {
    const { files } = await build({ out, quiet: true });
    for (const f of ['index.html', 'app.js', 'app.bundle.css', 'config.json', 'bookmarklet.txt', 'engine/worker.js', 'sw.js', '_headers']) assert.ok(existsSync(join(out, f)), f);
    assert.ok(!files.some((f) => /\.map$|guide-bookmark|\/guide\.js|\.mp4$/.test(f)));
    // The owner's dashboard is never a static file of the site (only the Access-checked function serves it).
    assert.ok(!files.some((f) => f.startsWith('/api/')));
    assert.ok(!readFileSync(join(out, 'app.js'), 'utf8').includes('sourceMappingURL'));
    const html = readFileSync(join(out, 'index.html'), 'utf8');
    assert.ok(!html.includes('modulepreload') && html.includes('/app.js'));
    const bm = readFileSync(join(out, 'bookmarklet.txt'), 'utf8');
    assert.ok(bm.startsWith('javascript:') && bm.includes('__JADWAL_ORIGIN__'));
    // The page fills in its own address; the result must still be valid JavaScript.
    const filled = decodeURIComponent(bm.slice(11).replace('__JADWAL_ORIGIN__', encodeURIComponent('https://jadwal.pages.dev')));
    assert.ok(filled.includes('var O = "https://jadwal.pages.dev";'));
    new vm.Script(filled);
    const sw = readFileSync(join(out, 'sw.js'), 'utf8');
    assert.ok(sw.includes('"/engine/worker.js"') && sw.includes('"/config.json"') && sw.includes('"/"') && !sw.includes('"/index.html"') && !sw.includes('"/api/') && sw.includes('(api|cdn-cgi)'));
    // The worker as it runs: only / and /demo page loads get the kept page; /api/ and /cdn-cgi/ (the
    // Access sign-in coming back) and any other address go to the network.
    const handlers = {};
    const swSelf = { addEventListener: (t, f) => { handlers[t] = f; } };
    vm.runInNewContext(sw, { self: swSelf, location: new URL('https://jadwal.dev/'), caches: { open: async () => ({ match: async () => null }) }, fetch: async () => null, URL });
    const answered = (path, mode = 'navigate') => { let used = false; handlers.fetch({ request: { method: 'GET', url: 'https://jadwal.dev' + path, mode }, respondWith: () => { used = true; } }); return used; };
    for (const p of ['/', '/?x=1', '/demo', '/demo/']) assert.ok(answered(p), p);
    for (const p of ['/api/stats', '/api/stats/', '/cdn-cgi/access/authorized?token=x', '/other', '/sw.js']) assert.ok(!answered(p), p);
    assert.ok(answered('/app.js', 'no-cors') && !answered('/api/stats/app.js', 'no-cors'));

    // The obfuscated engine: same answers as the plain one.
    const engine = readFileSync(join(out, 'engine', 'worker.js'), 'utf8');
    assert.ok(!/function solve|cleanInput|dayGap|feasible/.test(engine), 'engine names are hidden');
    let answer;
    const self = { postMessage: (m) => { answer = JSON.parse(JSON.stringify(m)); } };
    vm.runInNewContext(engine, { self, console });
    for (let seed = 1; seed <= 6; seed++) {
      const input = { courses: randomCase(seed, 6, 4), prefs: { ...defaultPrefs(), minHours: 6, maxHours: 14 } };
      self.onmessage({ data: { input, timeMs: 3000 } });
      const plain = solve(cleanInput(input), { timeMs: 3000, topK: 10 });
      assert.equal(answer.status, plain.status);
      assert.deepEqual(answer.results?.map((r) => r.metrics), plain.results?.map((r) => r.metrics));
    }
  } finally { rmSync(out, { recursive: true, force: true }); }
});

test('videos are sent in parts on Cloudflare (iPhone Safari needs 206)', async () => {
  const { videoPart } = await import('../functions/_middleware.js');
  const whole = () => new Response(new Uint8Array(1000).map((_, i) => i % 256), { status: 200, headers: { 'content-type': 'video/mp4' } });
  const r = await videoPart('bytes=0-1', whole());
  assert.equal(r.status, 206);
  assert.equal(r.headers.get('content-range'), 'bytes 0-1/1000');
  assert.deepEqual([...new Uint8Array(await r.arrayBuffer())], [0, 1]);
  const tail = await videoPart('bytes=-10', whole());
  assert.equal(tail.headers.get('content-range'), 'bytes 990-999/1000');
  const open = await videoPart('bytes=500-', whole());
  assert.equal(open.headers.get('content-length'), '500');
  assert.equal((await videoPart('bytes=2000-', whole())).status, 416);
  assert.equal((await videoPart(null, whole())).status, 200);
  const routes = JSON.parse(readFileSync(new URL('../public/_routes.json', import.meta.url), 'utf8'));
  assert.deepEqual(routes.include, ['/guide-bm-*', '/api/*'], 'only the videos and the section list go through functions');
});

test('the /demo sample data: 12 courses and 144 sections that pass the import checks, with a clash-free answer', () => {
  const s = JSON.parse(readFileSync(new URL('../demo/sample.json', import.meta.url), 'utf8'));
  assert.equal(s.courses.length, 12);
  assert.equal(s.courses.reduce((n, c) => n + c.sections.length, 0), 144);
  assert.equal(s.counts.sections, 144);
  // Only the course table: no field about the student.
  assert.deepEqual(Object.keys(s).sort(), ['counts', 'courses', 'warnings']);
  const input = cleanInput({ courses: s.courses, prefs: defaultPrefs() });
  assert.ok(input);
  const r = solve(input);
  assert.ok(r.results.length > 0);
});
