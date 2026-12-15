// Stress tests at the import limits: 40 courses, 800 sections, messy portal rows, many students.
// The page is made by tools/make-stress.mjs. Takes about two minutes, so it is not part of
// `npm test`: run it with `npm run stress`. Known limits are marked todo: they run and report,
// but do not fail the suite.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { loadStress, scenarios, randomPrefs, run, checkAnswer, checkResult, bruteBest, cmp, roles } from './stress-cases.js';
import { readPage } from '../public/import/read.js';
import { readFileSync } from 'node:fs';
import { parseHTML } from 'linkedom';
import { LIMITS, cleanInput } from '../public/engine/clean.js';

const { parsed, input } = loadStress();
const r = roles(parsed.courses);
const WORKER_LIMIT = 3000 + 8000; // run.js stops the search thread after this

test('the stress page is at the import limits and imports', () => {
  assert.equal(input.courses.length, LIMITS.courses);
  assert.equal(input.courses.reduce((n, c) => n + c.sections.length, 0), LIMITS.sections);
  const bytes = readFileSync(new URL('./fixtures/stress-portal.html', import.meta.url));
  const got = readPage(new Uint8Array(bytes), (h) => parseHTML(h).document);
  assert.equal(got.ok, true);
  assert.equal(got.imported.courses.length, 40);
});

test('messy rows are read as the import rules say', () => {
  const kinds = new Set(parsed.warnings.map((w) => w.kind));
  assert.ok(kinds.has('linkUnsure'), 'mixed lab order is flagged');
  assert.ok(kinds.has('duplicateSection'), 'a repeated row is dropped');
  assert.ok(kinds.has('unknownStatus'), 'an unclear status is flagged (and read as closed)');
  assert.equal(r.timeless.length, 2, 'graduation project and field training are kept');
  assert.equal(r.unsure.length, 3);
  for (const c of input.courses) for (const s of c.sections) {
    if (s.type === 'practical' && c.sections.some((x) => x.type === 'theory')) assert.ok(s.linkedTo, `${c.code}/${s.number} has a lecture`);
  }
});

test('a page with 41 courses is refused with a clear reason', () => {
  const bytes = readFileSync(new URL('./fixtures/stress-over-limit.html', import.meta.url));
  const got = readPage(new Uint8Array(bytes), (h) => parseHTML(h).document);
  assert.equal(got.ok, false);
  assert.equal(got.reason, 'tooMany');
});

for (const s of scenarios(parsed.courses)) {
  test(`scenario ${s.id}: ${s.title}`, () => {
    const { out, ms } = run(input, s.prefs);
    assert.ok(ms < WORKER_LIMIT, `took ${ms} ms, the app would give up`);
    if (s.expect === 'ok') assert.equal(out.status, 'ok');
    if (s.expect === 'none') {
      assert.equal(out.status, 'none');
      assert.ok(out.reasons.length > 0, 'says why');
    }
    assert.deepEqual(checkAnswer(out, parsed.courses, s.prefs), []);
  });
}

test('all 40 courses, nothing required: the best schedule is found within the app\'s 3 seconds', { todo: 'limit: at this size the search is cut at 3 s and shows 1 day off; given 30 s it finds 4' }, () => {
  const prefs = { targetHours: 16 };
  const fast = run(input, prefs, 3000).out, slow = run(input, prefs, 30000).out;
  assert.equal(cmp(checkResult(fast.results[0], parsed.courses, prefs).vector, checkResult(slow.results[0], parsed.courses, prefs).vector), 0);
});

test('required hours over the most chosen are explained as too many hours', () => {
  const s = scenarios(parsed.courses).find((x) => x.id === 'too-many-hours');
  const { out } = run(input, s.prefs);
  assert.equal(out.reasons[0].kind, 'requiredHours');
  assert.ok(out.reasons[0].hours > 30);
});

test('a repeated portal row is counted once', () => {
  assert.equal(parsed.counts.sections, input.courses.reduce((n, c) => n + c.sections.length, 0));
});

test('300 random students: no rule is ever broken', () => {
  const problems = [];
  for (let seed = 1; seed <= 300; seed++) {
    const prefs = randomPrefs(input.courses, seed);
    const { out, ms } = run(input, prefs, 400);
    if (ms > 400 + 8000) problems.push(`seed ${seed}: ${ms} ms`);
    for (const p of checkAnswer(out, parsed.courses, prefs)) problems.push(`seed ${seed} ${p}`);
  }
  assert.deepEqual(problems.slice(0, 10), []);
});

test('a section with more classes than the limit is never cut short: it is left out as having no time', () => {
  const many = Array.from({ length: 45 }, (_, i) => ({ day: 1 + (i % 5), start: 480 + 60 * Math.floor(i / 5), end: 530 + 60 * Math.floor(i / 5), room: '' }));
  const got = cleanInput({ courses: [{ code: 'X 1', name: 'X', hours: 3, sections: [{ number: '1', type: 'theory', status: 'open', meetings: many }] }] });
  assert.equal(got.courses[0].sections[0].meetings.length, 0);
  assert.equal(got.courses[0].sections[0].unknownTime, true);
});

test('small cases taken from the stress page: the best schedule matches brute force', () => {
  const pool = input.courses.filter((c) => !c.sections.some((s) => !s.meetings.length || s.meetings.length > 4));
  const plainPool = pool.filter((c) => c.sections.every((s) => s.type === 'theory'));
  const labPool = pool.filter((c) => c.sections.some((s) => s.type === 'practical'));
  for (let seed = 1; seed <= 80; seed++) {
    let x = seed;
    const rnd = () => { x = (x * 1664525 + 1013904223) >>> 0; return x / 2 ** 32; };
    const cut = (c, n) => ({ ...c, sections: c.sections.slice(0, n) });
    const courses = plainPool.slice().sort(() => rnd() - 0.5).slice(0, 5).map((c) => cut(c, 4 + Math.floor(rnd() * 3)));
    if (seed % 2) courses.push(cut(labPool[Math.floor(rnd() * labPool.length)], 8));
    const prefs = randomPrefs(courses, seed + 1000);
    prefs.unlink = false; prefs.blockedTeachers = [];
    const { out } = run({ courses }, prefs, 5000);
    assert.equal(out.complete, true, `seed ${seed}`);
    const best = bruteBest(courses, prefs);
    if (best === null) { assert.equal(out.status, 'none', `seed ${seed}`); continue; }
    assert.equal(out.status, 'ok', `seed ${seed}`);
    assert.deepEqual(checkAnswer(out, courses, prefs), [], `seed ${seed}`);
    assert.equal(cmp(checkResult(out.results[0], courses, prefs).vector, best), 0, `seed ${seed}`);
  }
});
