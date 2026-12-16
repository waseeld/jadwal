import { test } from 'node:test';
import assert from 'node:assert/strict';
import { solve, defaultPrefs } from '../public/engine/solve.js';
import { cleanInput } from '../public/engine/clean.js';
import { busyDays, expandBusy, cleanDays, overlaps } from '../public/engine/time.js';
import { mt, sec, course, randomCase, check, bruteBestDays } from './helpers.js';

const prefs = (over) => ({ ...defaultPrefs(), ...over });

test('picks the schedule with most days off', () => {
  const courses = [
    course('A', 3, [sec(1, [mt(1, '08:00', '08:50')]), sec(2, [mt(2, '08:00', '08:50')])]),
    course('B', 3, [sec(3, [mt(1, '09:00', '09:50')]), sec(4, [mt(3, '09:00', '09:50')])]),
  ];
  const r = solve({ courses, prefs: prefs({ targetHours: 6, modes: { A: 'required', B: 'required' } }) });
  assert.equal(r.status, 'ok');
  assert.equal(r.complete, true);
  assert.equal(r.results[0].metrics.daysOff, 4);
  assert.deepEqual(r.results[0].courses.map((c) => c.choices[0].sections[0].number).sort(), ['1', '3']);
});

test('no clash even by one minute', () => {
  const courses = [
    course('A', 3, [sec(1, [mt(1, '08:00', '08:51')])]),
    course('B', 3, [sec(2, [mt(1, '08:50', '09:40')])]),
  ];
  const r = solve({ courses, prefs: prefs({ targetHours: 6, modes: { A: 'required', B: 'required' } }) });
  assert.equal(r.status, 'none');
  assert.equal(r.reasons[0].kind, 'alwaysClash');
});

test('same times, different section number = one result with choices', () => {
  const courses = [
    course('A', 3, [sec(1, [mt(1, '08:00', '08:50')]), sec(2, [mt(1, '08:00', '08:50')], { instructor: 'X' })]),
  ];
  const r = solve({ courses, prefs: prefs({ targetHours: 3, modes: { A: 'required' } }) });
  assert.equal(r.results.length, 1);
  assert.equal(r.results[0].courses[0].choices.length, 2);
});

test('avoid courses are never used, optional fill the target', () => {
  const courses = [
    course('A', 3, [sec(1, [mt(1, '08:00', '08:50')])]),
    course('B', 3, [sec(2, [mt(2, '08:00', '08:50')])]),
    course('C', 3, [sec(3, [mt(3, '08:00', '08:50')])]),
  ];
  const r = solve({ courses, prefs: prefs({ targetHours: 6, modes: { A: 'required', C: 'avoid' } }) });
  assert.equal(r.status, 'ok');
  const codes = r.results[0].courses.map((c) => c.code).sort();
  assert.deepEqual(codes, ['A', 'B']);
});

test('target not reachable: stops and shows possible totals', () => {
  const courses = [
    course('A', 3, [sec(1, [mt(1, '08:00', '08:50')])]),
    course('B', 2, [sec(2, [mt(2, '08:00', '08:50')])]),
  ];
  const r = solve({ courses, prefs: prefs({ targetHours: 4 }) });
  assert.equal(r.status, 'none');
  const reason = r.reasons.find((x) => x.kind === 'targetHours');
  assert.deepEqual(reason.possible, [2, 3, 5]);
});

test('closed sections are out by default, and need staff help when allowed', () => {
  const courses = [course('A', 3, [sec(1, [mt(1, '08:00', '08:50')], { status: 'closed' })])];
  const off = solve({ courses, prefs: prefs({ targetHours: 3, modes: { A: 'required' } }) });
  assert.equal(off.status, 'none');
  assert.equal(off.reasons[0].kind, 'noSection');
  assert.equal(off.reasons[0].why.closed, 1);
  const on = solve({ courses, prefs: prefs({ targetHours: 3, modes: { A: 'required' }, includeClosed: true }) });
  assert.equal(on.status, 'ok');
  assert.equal(on.results[0].needsStaff, true);
  assert.deepEqual(on.results[0].staffRequests, [{ kind: 'closed', code: 'A', number: '1' }]);
});

test('open beats closed when all else is equal', () => {
  const courses = [course('A', 3, [
    sec(1, [mt(1, '08:00', '08:50')], { status: 'closed' }),
    sec(2, [mt(2, '08:00', '08:50')]),
  ])];
  const r = solve({ courses, prefs: prefs({ targetHours: 3, modes: { A: 'required' }, includeClosed: true }) });
  assert.equal(r.results[0].needsStaff, false);
});

test('theory and practical stay linked; unlinking needs staff help', () => {
  const courses = [course('A', 3, [
    sec(1, [mt(1, '08:00', '08:50')]),
    sec(11, [mt(3, '08:00', '09:40')], { type: 'practical', linkedTo: '1' }),
    sec(2, [mt(2, '08:00', '08:50')]),
    sec(12, [mt(2, '10:00', '11:40')], { type: 'practical', linkedTo: '2' }),
  ])];
  const base = { targetHours: 3, modes: { A: 'required' } };
  const linked = solve({ courses, prefs: prefs(base) });
  // Linked: 1+11 (2 days) or 2+12 (1 day). Best is 2+12.
  assert.deepEqual(linked.results[0].courses[0].choices[0].sections.map((s) => s.number), ['2', '12']);
  assert.equal(linked.results.length, 2);
  const unlinked = solve({ courses, prefs: prefs({ ...base, unlink: true }) });
  assert.equal(unlinked.results.length, 4);
  assert.ok(unlinked.results.some((x) => x.staffRequests.some((q) => q.kind === 'unlinked')));
});

test('busy times never get a class', () => {
  const courses = [course('A', 3, [sec(1, [mt(1, '08:00', '08:50')]), sec(2, [mt(2, '08:00', '08:50')])])];
  const r = solve({ courses, prefs: prefs({ targetHours: 3, busy: [mt(1, '07:00', '12:00')] }) });
  assert.equal(r.results.length, 1);
  assert.equal(r.results[0].courses[0].choices[0].sections[0].number, '2');
});

test('lunch: needs a free break in the window, ends by 13:45', () => {
  const courses = [
    course('A', 3, [sec(1, [mt(1, '12:00', '12:50')])]),
    course('B', 3, [sec(2, [mt(1, '13:00', '13:50')]), sec(3, [mt(1, '12:50', '13:15')])]),
  ];
  const on = (minutes) => prefs({ targetHours: 6, modes: { A: 'required', B: 'required' }, lunch: { on: true, slot: 'after', minutes } });
  // A 12:00-12:50, B 13:00-13:50: free 12:50-13:00 only (10 min) -> no 30 min break.
  // A + B(3) 12:50-13:15: free 13:15-13:45 = 30 min -> ok for 30, not for 40.
  const r30 = solve({ courses, prefs: on(30) });
  assert.equal(r30.status, 'ok');
  assert.equal(r30.results[0].courses.find((c) => c.code === 'B').choices[0].sections[0].number, '3');
  const r40 = solve({ courses, prefs: on(40) });
  assert.equal(r40.status, 'none');
  assert.ok(r40.reasons.some((x) => x.kind === 'blockingRule' && x.rule === 'lunch'));
});

test('lunch before 12 starts at 10:00', () => {
  const courses = [course('A', 3, [sec(1, [mt(1, '08:00', '09:50'), mt(1, '10:30', '12:00')])])];
  const p = (minutes) => prefs({ targetHours: 3, lunch: { on: true, slot: 'before', minutes } });
  assert.equal(solve({ courses, prefs: p(30) }).status, 'ok');   // 10:00-10:30 free
  assert.equal(solve({ courses, prefs: p(40) }).status, 'none');
});

test('locked section and blocked teacher', () => {
  const courses = [course('A', 3, [sec(1, [mt(1, '08:00', '08:50')]), sec(2, [mt(2, '08:00', '08:50')], { instructor: 'Bad' })])];
  const locked = solve({ courses, prefs: prefs({ targetHours: 3, lockedSections: { A: ['2'] } }) });
  assert.equal(locked.results[0].courses[0].choices[0].sections[0].number, '2');
  const blocked = solve({ courses, prefs: prefs({ targetHours: 3, blockedTeachers: ['Bad'] }) });
  assert.equal(blocked.results.length, 1);
  assert.equal(blocked.results[0].courses[0].choices[0].sections[0].number, '1');
});

test('the student order of goals is used', () => {
  // Option 1: one day but a long gap. Option 2: two days, no gap.
  const courses = [
    course('A', 3, [sec(1, [mt(1, '08:00', '08:50')])]),
    course('B', 3, [sec(2, [mt(1, '13:00', '13:50')]), sec(3, [mt(2, '08:00', '08:50')])]),
  ];
  const base = { targetHours: 6, modes: { A: 'required', B: 'required' } };
  const daysFirst = solve({ courses, prefs: prefs({ ...base, order: ['daysOff', 'gaps'] }) });
  assert.equal(daysFirst.results[0].metrics.daysOff, 4);
  const gapsFirst = solve({ courses, prefs: prefs({ ...base, order: ['gaps', 'daysOff'] }) });
  assert.equal(gapsFirst.results[0].metrics.gapMinutes, 0);
});

test('random cases: every result passes the checker and the best matches brute force', () => {
  for (let seed = 1; seed <= 60; seed++) {
    const courses = randomCase(seed, 5, 4);
    const modes = { C0: 'required', C1: 'required' };
    const input = { courses, prefs: prefs({ targetHours: 10, modes }) };
    const r = solve(input, { timeMs: 3000 });
    const best = bruteBestDays(input);
    if (best === Infinity) { assert.equal(r.status, 'none', `seed ${seed}`); continue; }
    assert.equal(r.status, 'ok', `seed ${seed}`);
    for (const res of r.results) assert.equal(check(res, input), null, `seed ${seed}`);
    assert.equal(r.results[0].metrics.attendanceDays, best, `seed ${seed}`);
  }
});

test('unknown-time sections are skipped and reported, never placed', () => {
  const courses = [course('A', 3, [sec(1, [], { unknownTime: true }), sec(2, [mt(1, '08:00', '08:50')])])];
  const r = solve({ courses, prefs: prefs({ targetHours: 3 }) });
  assert.deepEqual(r.unknownTime, [{ code: 'A', number: '1' }]);
  assert.equal(r.results[0].courses[0].choices[0].sections[0].number, '2');
});

test('a real-size case (12 courses, 144 sections) finishes and proves the best', () => {
  const courses = randomCase(777, 12, 12);
  const modes = Object.fromEntries(courses.slice(0, 6).map((c) => [c.code, 'required']));
  const req = courses.slice(0, 6).reduce((s, c) => s + c.hours, 0);
  const r = solve({ courses, prefs: prefs({ targetHours: req + 5, modes }) }, { timeMs: 2000 });
  assert.ok(['ok', 'none'].includes(r.status));
  assert.equal(r.complete, true, `took ${r.searchMs} ms`);
});

test('the normal 10-minute break between classes is not a gap', () => {
  const courses = [
    course('A', 3, [sec(1, [mt(1, '08:00', '08:50')])]),
    course('B', 3, [sec(2, [mt(1, '09:00', '09:50')])]),
    course('C', 3, [sec(3, [mt(1, '11:00', '11:50')])]),
  ];
  const two = solve({ courses: courses.slice(0, 2), prefs: prefs({ targetHours: 6 }) });
  assert.equal(two.results[0].metrics.gapMinutes, 0);
  const three = solve({ courses, prefs: prefs({ targetHours: 9 }) });
  assert.equal(three.results[0].metrics.gapMinutes, 60);
});

test('hours range: days off first by default; more hours first when the student ranks it first', () => {
  // A and B share Sunday; C alone needs Monday.
  const courses = [
    course('A', 3, [sec(1, [mt(1, '08:00', '08:50')])]),
    course('B', 3, [sec(2, [mt(1, '09:00', '09:50')])]),
    course('C', 3, [sec(3, [mt(2, '08:00', '08:50')])]),
  ];
  const days = solve({ courses, prefs: prefs({ minHours: 3, maxHours: 9 }) });
  assert.equal(days.status, 'ok');
  assert.equal(days.results[0].metrics.daysOff, 4);
  assert.equal(days.results[0].metrics.hours, 6, 'among the 4-days-off schedules, the most hours');
  assert.ok(days.results.every((r) => r.metrics.hours >= 3 && r.metrics.hours <= 9));
  const more = solve({ courses, prefs: prefs({ minHours: 3, maxHours: 9, order: ['hours', 'daysOff', 'gaps', 'finishEarly', 'startLate'] }) });
  assert.equal(more.results[0].metrics.hours, 9);
  const none = solve({ courses, prefs: prefs({ minHours: 12, maxHours: 15 }) });
  assert.equal(none.status, 'none');
  assert.equal(none.reasons[0].kind, 'targetHours');
  assert.equal(none.reasons[0].target, '12–15');
});

test('expandBusy and cleanInput normalize legacy single-day and multi-day busy entries and merge overlaps', () => {
  assert.deepEqual(busyDays({ day: 2, start: 480, end: 720 }), [2]);
  assert.deepEqual(busyDays({ days: [5, 1, 1, 9, 'bad', 3], start: 480, end: 720 }), [1, 3, 5]);
  assert.deepEqual(busyDays(null), []);

  const merged = expandBusy([
    { days: [1, 3, 5], start: 480, end: 600 },
    { day: 1, start: 540, end: 720 },          // overlaps day 1
    { day: 3, start: 600, end: 660 },          // touches day 3
    { day: 2, start: 900, end: 800 },          // invalid: end <= start
    { days: [6, 0], start: 480, end: 600 },    // invalid days
    null,
  ]);
  assert.deepEqual(merged, [
    { day: 1, start: 480, end: 720 },
    { day: 3, start: 480, end: 660 },
    { day: 5, start: 480, end: 600 },
  ]);

  const cleaned = cleanInput({
    courses: [course('A', 3, [sec(1, [mt(1, '08:00', '08:50')])])],
    prefs: { busy: [{ days: [1, 2, 3, 4, 5], start: 840, end: 1020 }, { day: 1, start: 900, end: 1080 }] },
  });
  assert.deepEqual(cleaned.prefs.busy, [
    { day: 1, start: 840, end: 1080 },
    { day: 2, start: 840, end: 1020 },
    { day: 3, start: 840, end: 1020 },
    { day: 4, start: 840, end: 1020 },
    { day: 5, start: 840, end: 1020 },
  ]);
});

test('multi-day and every-day busy entries block classes on all selected days and diagnose clearly', () => {
  const courses = [course('A', 3, [
    sec(1, [mt(1, '08:00', '08:50')]),
    sec(2, [mt(3, '08:00', '08:50')]),
    sec(3, [mt(4, '08:00', '08:50')]),
  ])];
  // Block Sun (1) and Tue (3): only Wed (4) remains.
  const multi = solve({ courses, prefs: prefs({ targetHours: 3, modes: { A: 'required' }, busy: [{ days: [1, 3], start: 420, end: 600 }] }) });
  assert.equal(multi.status, 'ok');
  assert.equal(multi.results.length, 1);
  assert.equal(multi.results[0].courses[0].choices[0].sections[0].number, '3');

  // Block every day (1..5) in the morning: no schedule, diagnose points to busy.
  const every = solve({ courses, prefs: prefs({ targetHours: 3, modes: { A: 'required' }, busy: [{ days: [1, 2, 3, 4, 5], start: 420, end: 600 }] }) });
  assert.equal(every.status, 'none');
  assert.equal(every.reasons[0].kind, 'noSection');
  assert.equal(every.reasons[0].why.busy, 3);
});

test('cleanInput and cleanDays sanitize offDays and preferOffDays', () => {
  assert.deepEqual(cleanDays([5, 1, 5, 0, 6, 'bad', 3.5, 3]), [1, 3, 5]);
  assert.deepEqual(cleanDays(null), []);
  const cleaned = cleanInput({
    courses: [course('A', 3, [sec(1, [mt(1, '08:00', '08:50')])])],
    prefs: { offDays: [5, 5, 9], preferOffDays: [1, 5, 0, 2] },
  });
  assert.deepEqual(cleaned.prefs.offDays, [5]);
  assert.deepEqual(cleaned.prefs.preferOffDays, [1, 2], 'days already in offDays are dropped from preferOffDays');
});

test('preferOffDays favors keeping chosen day(s) free and falls back gracefully when impossible', () => {
  // Sec 1 meets Thu (5); Sec 2 meets Mon (2) with a larger gap. Preferring Thu off picks Sec 2.
  const courses = [
    course('A', 3, [sec(1, [mt(5, '08:00', '08:50')]), sec(2, [mt(2, '11:00', '11:50')])]),
    course('B', 3, [sec(3, [mt(2, '08:00', '08:50')])]),
  ];
  const r = solve({ courses, prefs: prefs({ targetHours: 6, modes: { A: 'required', B: 'required' }, preferOffDays: [5] }) });
  assert.equal(r.status, 'ok');
  assert.equal(r.results[0].courses.find((c) => c.code === 'A').choices[0].sections[0].number, '2');
  assert.ok(!r.results[0].courses.flatMap((c) => c.meetings).some((m) => m.day === 5));

  // Fallback: required course C ONLY meets on Thu (5); solver still finds a schedule instead of failing.
  const forced = [
    course('C', 3, [sec(1, [mt(5, '08:00', '08:50')])]),
    course('D', 3, [sec(2, [mt(5, '09:00', '09:50')]), sec(3, [mt(1, '08:00', '08:50')])]),
  ];
  const fb = solve({ courses: forced, prefs: prefs({ targetHours: 6, modes: { C: 'required', D: 'required' }, preferOffDays: [5] }) });
  assert.equal(fb.status, 'ok');
  assert.equal(fb.results[0].metrics.attendanceDays, 1, 'falls back to normal daysOff optimization');
});

test('offDays excludes classes on chosen days, keeps timeless courses, and diagnoses clearly', () => {
  const courses = [
    course('A', 3, [sec(1, [mt(5, '08:00', '08:50')]), sec(2, [mt(2, '08:00', '08:50')])]),
    course('PROJ', 3, [sec(10, [], { unknownTime: true })]),
  ];
  const ok = solve({ courses, prefs: prefs({ targetHours: 6, modes: { A: 'required', PROJ: 'required' }, offDays: [5] }) });
  assert.equal(ok.status, 'ok');
  assert.equal(ok.results[0].courses.find((c) => c.code === 'A').choices[0].sections[0].number, '2');

  // Required course only meets on Thu (5): noSection with why.offDay.
  const onlyThu = [course('A', 3, [sec(1, [mt(5, '08:00', '08:50')]), sec(2, [mt(5, '10:00', '10:50')])])];
  const noSec = solve({ courses: onlyThu, prefs: prefs({ targetHours: 3, modes: { A: 'required' }, offDays: [5] }) });
  assert.equal(noSec.status, 'none');
  assert.equal(noSec.reasons[0].kind, 'noSection');
  assert.equal(noSec.reasons[0].why.offDay, 2);

  // Optional courses cannot reach target hours without Thu (5): diagnose reports blockingRule offDays.
  const opts = [
    course('A', 3, [sec(1, [mt(1, '08:00', '08:50')])]),
    course('B', 3, [sec(2, [mt(5, '08:00', '08:50')])]),
  ];
  const blocked = solve({ courses: opts, prefs: prefs({ targetHours: 6, offDays: [5] }) });
  assert.equal(blocked.status, 'none');
  assert.ok(blocked.reasons.some((x) => x.kind === 'blockingRule' && x.rule === 'offDays'));
});

test('preferOffDays branch-and-bound matches brute force on 25 random cases', () => {
  const bruteBestPref = (courses, target, prefer) => {
    let best = null;
    const pick = [];
    const rec = (i, h) => {
      if (i === courses.length) {
        if (h !== target) return;
        const all = pick.flat();
        for (let a = 0; a < all.length; a++) for (let b = a + 1; b < all.length; b++) if (overlaps(all[a], all[b])) return;
        const usedSet = new Set(all.map((m) => m.day));
        const prefUsed = prefer.filter((d) => usedSet.has(d)).length;
        const pair = [prefUsed, usedSet.size];
        if (!best || pair[0] < best[0] || (pair[0] === best[0] && pair[1] < best[1])) best = pair;
        return;
      }
      for (const s of courses[i].sections) {
        if (s.status === 'closed') continue;
        pick.push(s.meetings); rec(i + 1, h + courses[i].hours); pick.pop();
      }
      rec(i + 1, h);
    };
    rec(0, 0);
    return best;
  };
  for (let seed = 101; seed <= 125; seed++) {
    const courses = randomCase(seed, 5, 4);
    const prefer = seed % 2 ? [5] : [1, 5];
    const target = courses.slice(0, 3).reduce((s, c) => s + c.hours, 0);
    const r = solve({ courses, prefs: prefs({ targetHours: target, preferOffDays: prefer }) });
    const want = bruteBestPref(courses, target, prefer);
    if (!want) { assert.equal(r.status, 'none', `seed ${seed}`); continue; }
    assert.equal(r.status, 'ok', `seed ${seed}`);
    const usedSet = new Set(r.results[0].courses.flatMap((c) => c.meetings).map((m) => m.day));
    const got = [prefer.filter((d) => usedSet.has(d)).length, usedSet.size];
    assert.deepEqual(got, want, `seed ${seed}`);
  }
});
