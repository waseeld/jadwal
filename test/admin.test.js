// The owner's dashboard (admin/): every number checked against a plain-JavaScript count of the raw
// rows (an "oracle" written separately from the SQL), on made-up data full of edge cases: visits
// across Riyadh midnight, one student on two devices, browsers that never imported, guessed and
// unknown majors, the demo and sample modes, English button words, saves on the wrong page.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
const H = 3600e3, D = 864e5;
import { QUERIES, statement, readOnly, readFilters, loadStats, dayStart, dayEnd, riyadhDay, NONE, EMPTY, LABELS, SAVE_TARGETS } from '../admin/lib/stats.js';
import { makeData, load } from './admin-data.js';

// D1 over Node's SQLite: prepare/bind/all/first/batch, like the real binding (batch returns results).
function fakeDB(db) {
  const stmt = (sql, args = []) => ({
    sql, args, bind: (...a) => stmt(sql, a),
    all: async () => ({ results: db.prepare(sql).all(...args), meta: { rows_read: 1 } }),
    first: async () => db.prepare(sql).get(...args) ?? null,
  });
  return { prepare: (sql) => stmt(sql), batch: async (list) => list.map((s) => ({ results: db.prepare(s.sql).all(...s.args), meta: { rows_read: 1 } })) };
}

// ---------- the oracle: the same numbers, counted by hand from the raw rows ----------
function oracle(data, f) {
  const devOf = new Map(data.devices.map((d) => [d.anon, d]));
  const personOf = (anon) => devOf.get(anon)?.student || anon;
  const profiles = new Map();
  for (const d of data.devices) {
    const p = personOf(d.anon);
    const cur = profiles.get(p);
    const newer = !cur || d.last_seen > cur.last_seen || (d.last_seen === cur.last_seen && d.anon > cur.anon);
    const all = [...(cur?.all || []), d];
    profiles.set(p, { ...(newer ? d : cur), all });
  }
  const fit = (prof) => ['college', 'major', 'campus'].every((k) => !f[k] || (prof ? prof[k] || EMPTY : NONE) === f[k]);
  const lo = dayStart(f.from), hi = dayEnd(f.to);
  const real = data.visits.filter((v) => v.mode === 'real');
  const firstDay = new Map();
  for (const v of real) { const p = personOf(v.anon); const d = riyadhDay(v.first_ts); if (!firstDay.has(p) || d < firstDay.get(p)) firstDay.set(p, d); }
  const all = [];
  for (const v of real) for (const e of v.events) {
    const person = personOf(v.anon);
    if (e.ts < lo || e.ts > hi || !fit(profiles.get(person))) continue;
    all.push({ ...e, person, visit: v.anon + '|' + v.visit, d: riyadhDay(e.ts), h: new Date(e.ts + 3 * H).getUTCHours(), wd: new Date(e.ts + 3 * H).getUTCDay() });
  }
  // The slot picked on a chart: the day chart keeps every day, the heat map every hour.
  const onDay = (e) => !f.day || e.d === f.day, inSlot = (e) => (f.wd < 0 || e.wd === f.wd) && (f.hour < 0 || e.h === f.hour);
  const ev = all.filter((e) => onDay(e) && inSlot(e)), evDays = all.filter(inSlot), evHeat = all.filter(onDay);
  const uniq = (a) => new Set(a).size;
  const isSave = (e) => e.type === 'click' && e.page === '/results' && SAVE_TARGETS.includes(e.target);
  const people = (pred) => uniq(ev.filter(pred).map((e) => e.person));
  const count = (pred) => ev.filter(pred).length;
  const totals = {
    people: uniq(ev.map((e) => e.person)), visits: uniq(ev.map((e) => e.visit)), events: ev.length,
    importers: people((e) => e.type === 'import'), imports: count((e) => e.type === 'import'),
    searchers: people((e) => e.type === 'search'), searches: count((e) => e.type === 'search'),
    savers: people(isSave), saves: count(isSave), no_profile: people((e) => !profiles.get(e.person)),
  };
  const days = [...new Set(evDays.map((e) => e.d))].sort();
  const daily = days.map((d) => {
    const x = evDays.filter((e) => e.d === d);
    return { day: d, people: uniq(x.map((e) => e.person)), visits: uniq(x.map((e) => e.visit)), new_people: uniq(x.filter((e) => firstDay.get(e.person) === d).map((e) => e.person)),
      imports: x.filter((e) => e.type === 'import').length, searches: x.filter((e) => e.type === 'search').length, importers: uniq(x.filter((e) => e.type === 'import').map((e) => e.person)) };
  });
  const persons = [...new Set(ev.map((e) => e.person))];
  const since = f.day || f.from;
  const newReturning = { new_people: persons.filter((p) => firstDay.get(p) >= since).length, returning_people: persons.filter((p) => firstDay.get(p) < since).length };
  const byPerson = (pred) => persons.filter((p) => ev.some((e) => e.person === p && pred(e)));
  const I = new Set(byPerson((e) => e.type === 'import')), S = new Set(byPerson((e) => e.type === 'search')), V = new Set(byPerson(isSave));
  const funnel = { opened: persons.length, imported: I.size, searched: [...I].filter((p) => S.has(p)).length, saved: [...I].filter((p) => S.has(p) && V.has(p)).length, any_searched: S.size, any_saved: V.size };
  const scr = new Map();
  for (const e of ev) scr.set(e.visit, (scr.get(e.visit) || 0) + (e.type === 'time' ? e.ms : 0));
  const timed = [...scr.values()].filter((x) => x > 0).sort((a, b) => a - b);
  const med = timed.length ? (timed[Math.floor((timed.length - 1) / 2)] + timed[Math.floor(timed.length / 2)]) / 2 : null;
  const label = (t) => LABELS[t] || t;
  const clickMap = new Map();
  for (const e of ev.filter((x) => x.type === 'click')) {
    const k = e.page + '\u0000' + label(e.target);
    const c = clickMap.get(k) || { clicks: 0, people: new Set() };
    c.clicks++; c.people.add(e.person); clickMap.set(k, c);
  }
  const heat = new Map();
  for (const e of evHeat) { const k = `${e.wd}-${e.h}`; const c = heat.get(k) || new Set(); c.add(e.visit); heat.set(k, c); }
  // Everyone who ever imported (the filters apply, the dates do not).
  const fprof = [...profiles.entries()].filter(([, p]) => fit(p));
  const majorsAll = new Map();
  for (const [, p] of fprof) {
    const k = [p.college, p.major, p.campus].join('|');
    const m = majorsAll.get(k) || { people: 0, devices: 0, imports: 0, from_page: 0, with_key: 0, new_in_range: 0 };
    const firstSeen = p.all.map((d) => d.first_seen).sort()[0];
    m.people++; m.devices += p.all.length; m.imports += p.all.reduce((s, d) => s + d.imports, 0); m.from_page += p.source === 'page' ? 1 : 0;
    m.with_key += p.all.some((d) => d.student) ? 1 : 0; m.new_in_range += firstSeen >= f.from && firstSeen <= f.to ? 1 : 0;
    majorsAll.set(k, m);
  }
  const term = f.term;
  const courseCount = new Map();
  const fpSet = new Map(fprof);
  for (const c of data.courses.filter((x) => x.term === term)) {
    const p = personOf(c.anon);
    if (!fpSet.has(p)) continue;
    const s = courseCount.get(c.code) || new Set(); s.add(p); courseCount.set(c.code, s);
  }
  // The community window's buttons count only in visits where it was shown.
  const shownVisits = new Set(ev.filter((e) => e.type === 'popup').map((e) => e.visit));
  const inShown = (pred) => (e) => shownVisits.has(e.visit) && pred(e);
  const isJoin = (e) => e.type === 'click' && e.target === 'invite:join', isJoined = (e) => e.type === 'click' && ['invite:joined', 'انضممت', 'I joined'].includes(e.target);
  const community = {
    shown: count((e) => e.type === 'popup'), shown_people: people((e) => e.type === 'popup'),
    join_clicks: count(inShown(isJoin)),
    joined_clicks: count(inShown(isJoined)),
    // «Later» alone is not counted: the donation bar has a «Later» too.
    later_clicks: count(inShown((e) => e.type === 'click' && ['invite:later', 'لاحقًا'].includes(e.target))),
    joined_people: people(inShown((e) => isJoin(e) || isJoined(e))),
    whatsapp_people: people((e) => e.type === 'click' && e.target === 'out chat.whatsapp.com'),
  };
  const pages = new Map();
  for (const e of ev.filter((x) => x.type === 'view' || x.type === 'time')) {
    const g = pages.get(e.page) || { views: 0, people: new Set(), total_ms: 0, timed: new Set() };
    if (e.type === 'view') { g.views++; g.people.add(e.person); } else { g.total_ms += e.ms; g.timed.add(e.visit); }
    pages.set(e.page, g);
  }
  return { totals, daily, newReturning, funnel, timed, med, clickMap, heat, majorsAll, courseCount, community, pages };
}

const params = (o) => new URLSearchParams(o);
const CASES = [
  { from: '2026-12-01', to: '2026-12-31', term: '1448-2' },
  { from: '2026-12-06', to: '2026-12-09', term: '1448-2' },
  { from: '2026-12-01', to: '2026-12-31', college: 'الشريعة', term: '1448-2' },
  { from: '2026-12-03', to: '2026-12-20', college: 'غير معروف', major: 'غير معروف', term: '1448-2' },
  { from: '2026-12-01', to: '2026-12-31', college: NONE, term: '1448-2' },
  { from: '2026-12-01', to: '2026-12-31', campus: 'الرياض', term: '1448-1' },
  { from: '2026-12-01', to: '2026-12-31', campus: EMPTY, term: '1448-2' }, // no campus on the page
  { from: '2027-03-01', to: '2027-03-05', term: '1448-2' }, // nothing there
  // A slot picked on a chart: one day, a week day, an hour, both, and with a college.
  { from: '2026-12-01', to: '2026-12-31', term: '1448-2', day: '2026-12-08' },
  { from: '2026-12-01', to: '2026-12-31', term: '1448-2', wd: '2' },
  { from: '2026-12-01', to: '2026-12-31', term: '1448-2', hour: '21' },
  { from: '2026-12-01', to: '2026-12-31', term: '1448-2', wd: '0', hour: '19' },
  { from: '2026-12-01', to: '2026-12-31', term: '1448-2', day: '2026-12-08', hour: '22', college: 'الشريعة' },
];

const data = makeData();
const DB = fakeDB(load(data));

for (const c of CASES) {
  test(`every number matches the raw rows: ${JSON.stringify(c)}`, async () => {
    const f = readFilters(params(c), dayStart('2027-06-01'));
    const got = await loadStats(DB, f);
    const want = oracle(data, f);
    assert.deepEqual({ ...got.totals }, want.totals, 'totals');
    // Days: the SQL list has every day of the range (zeros filled in); the oracle only the busy ones.
    assert.equal(got.daily.length, (dayStart(f.to) - dayStart(f.from)) / D + 1);
    assert.deepEqual(got.daily.filter((x) => x.people > 0).map((x) => ({ ...x })), want.daily, 'daily');
    assert.deepEqual({ ...got.newReturning }, want.newReturning, 'new and returning');
    assert.deepEqual({ ...got.funnel }, want.funnel, 'funnel');
    assert.equal(got.visitTime.count ?? 0, want.timed.length, 'timed visits');
    assert.equal(got.visitTime.median ?? null, want.med, 'median visit time');
    if (want.timed.length) assert.equal(got.visitTime.p90, want.timed[Math.ceil(0.9 * want.timed.length) - 1], '90th');
    const clicks = new Map(got.clicks.map((x) => [x.page + '\u0000' + x.target, x]));
    for (const [k, v] of [...want.clickMap].sort((a, b) => b[1].clicks - a[1].clicks).slice(0, 20)) {
      assert.equal(clicks.get(k)?.clicks, v.clicks, 'clicks ' + k);
      assert.equal(clicks.get(k)?.people, v.people.size, 'click people ' + k);
    }
    assert.equal(got.pages.length, want.pages.size, 'pages');
    for (const x of got.pages) assert.deepEqual([x.views, x.people, x.total_ms, x.timed_visits], [want.pages.get(x.page).views, want.pages.get(x.page).people.size, want.pages.get(x.page).total_ms, want.pages.get(x.page).timed.size], 'page ' + x.page);
    for (const x of got.heat) assert.equal(x.visits, want.heat.get(`${x.wd}-${x.h}`).size, 'heat');
    assert.equal(got.heat.reduce((s, x) => s + 1, 0), want.heat.size);
    const ma = new Map(got.majorsAll.map((x) => [[x.college, x.major, x.campus].join('|'), x]));
    assert.equal(ma.size, want.majorsAll.size);
    for (const [k, v] of want.majorsAll) assert.deepEqual({ people: ma.get(k).people, devices: ma.get(k).devices, imports: ma.get(k).imports, from_page: ma.get(k).from_page, with_key: ma.get(k).with_key, new_in_range: ma.get(k).new_in_range }, v, 'major ' + k);
    for (const x of got.coursesAll) assert.equal(x.people, want.courseCount.get(x.code).size, 'course ' + x.code);
    assert.equal(got.coursesAll.length, Math.min(30, want.courseCount.size));
    for (const k of Object.keys(want.community)) assert.equal(got.community[k], want.community[k], 'community ' + k);
    if (c.day || c.wd || c.hour) assert.ok(got.totals.people > 0 && got.clicks.length > 0, 'the slot has data');
    // Active by major adds up to everyone active.
    assert.equal(got.majorsActive.reduce((s, x) => s + x.active, 0), want.totals.people);
  });
}

test('one student on two devices counts once, under the newest device\'s major', async () => {
  const f = readFilters(params({ from: '2026-11-01', to: '2026-12-31', term: '1448-2' }), dayStart('2027-06-01'));
  const got = await loadStats(DB, f);
  // k-same: device 0 (الشريعة) and device 1 (الحديث, seen 5 days later). One person, two devices,
  // under the newer device's college and major.
  const hadith = got.majorsAll.find((x) => x.college === 'الحديث' && x.major === 'الحديث');
  const sharia = got.majorsAll.find((x) => x.college === 'الشريعة' && x.major === 'الشريعة');
  assert.equal(hadith.devices - hadith.people, 1, 'one person in الحديث has two devices');
  assert.equal(sharia.devices, sharia.people, 'and is not counted under الشريعة');
  assert.equal(got.majorsAll.reduce((s, x) => s + x.devices, 0), data.devices.length);
  assert.equal(got.majorsAll.reduce((s, x) => s + x.people, 0), data.devices.length - 1);
  assert.ok(got.totals.people > 10 && got.funnel.saved > 0 && got.community.shown > 0, 'the made-up data reaches every number');
  // The window's buttons outside a visit that showed it are left out (the made-up data has both).
  const raw = data.visits.filter((v) => v.mode === 'real').flatMap((v) => v.events).filter((e) => e.type === 'click' && e.target.startsWith('invite:') && e.ts >= dayStart(f.from) && e.ts <= dayEnd(f.to)).length;
  const counted = got.community.join_clicks + got.community.joined_clicks + got.community.later_clicks;
  assert.ok(counted > 0 && counted < raw, `${counted} of ${raw}`);
});

test('sections: closed counts, changes in the range and versions still waiting', async () => {
  const got = await loadStats(DB, readFilters(params({ from: '2026-12-01', to: '2026-12-31', term: '1448-2' }), dayStart('2027-06-01')));
  assert.equal(got.sections.sections, data.sections.length);
  assert.equal(got.sections.closed, data.sections.filter((s) => s.status === 'closed').length);
  assert.deepEqual(got.changes.map((x) => [x.code, x.day]), [['حدث 100', '2026-12-05']], 'حدث 101 was the first version, not a change');
  assert.deepEqual(got.pending.map((x) => [x.code, x.votes]), [['حدث 102', 1]]);
  const none = await loadStats(DB, readFilters(params({ from: '2026-12-06', to: '2026-12-31', term: '1448-2' }), dayStart('2027-06-01')));
  assert.equal(none.changes.length, 0);
});

test('button words: English folded into Arabic, words that mean two buttons left alone', () => {
  assert.equal(LABELS['Add to calendar'], 'إضافة للتقويم');
  assert.equal(LABELS.Image, 'حفظ كصورة');
  assert.equal(LABELS.Later, undefined, 'the community window and the donation bar both say «Later»');
  assert.equal(LABELS['لاحقًا'], 'نافذة المجتمع: لاحقًا');
});

test('sections as a week: every meeting hour counted, closed ones apart', async () => {
  const got = await loadStats(DB, readFilters(params({ from: '2026-12-01', to: '2026-12-31', term: '1448-2' }), dayStart('2027-06-01')));
  const want = new Map();
  for (const s of data.sections) for (const m of s.meetings) for (let h = Math.floor(m.start / 60); h * 60 < m.end; h++) {
    const c = want.get(`${m.day}-${h}`) || { all: 0, closed: 0 };
    c.all++; if (s.status === 'closed') c.closed++;
    want.set(`${m.day}-${h}`, c);
  }
  assert.equal(got.sectionWeek.length, want.size);
  for (const x of got.sectionWeek) assert.deepEqual({ all: x.all, closed: x.closed }, want.get(`${x.day}-${x.h}`), `${x.day}-${x.h}`);
  assert.equal(got.sectionGrid.reduce((n, c) => n + c.sections.length, 0), data.sections.length, 'fewer than 40 courses: all of them');
  assert.equal(got.sectionGrid[0].people, Math.max(...got.sectionGrid.map((c) => c.people)), 'most imported first');
  // Each section's meetings come with it, so a picked hour on the week finds exactly that cell's
  // sections: all of them (sectionMeets), not only the 40 most imported courses (sectionGrid).
  const picked = (g) => { for (const x of g.sectionWeek) {
    const hits = g.sectionMeets.flatMap((c) => c.sections).filter((sec) => sec.meets.some(([day, a, b]) => day === x.day && a < (x.h + 1) * 60 && b > x.h * 60));
    assert.deepEqual([hits.length, hits.filter((sec) => sec.status === 'closed').length], [x.all, x.closed], `picked ${x.day}-${x.h}`);
  } };
  picked(got);
  // A major chosen: only the courses its students imported.
  const one = await loadStats(DB, readFilters(params({ from: '2026-12-01', to: '2026-12-31', term: '1448-2', college: 'الدعوة' }), dayStart('2027-06-01')));
  const codes = new Set(data.courses.filter((c) => c.term === '1448-2' && data.devices.find((d) => d.anon === c.anon)?.college === 'الدعوة').map((c) => c.code));
  assert.deepEqual(new Set(one.sectionGrid.map((c) => c.code)), codes);
  picked(one);
  assert.deepEqual(new Set(one.sectionMeets.map((c) => c.code)), codes, 'the picked-hour list follows the same courses');
});

test('a picked hour on the sections\' week lists every course meeting then, past the 40 most imported', async () => {
  const more = makeData();
  for (let i = 0; i < 45; i++) more.sections.push({ term: '1448-2', code: `زيد ${200 + i}`, type: 'theory', number: '1', name: 'مقرر', status: i % 3 ? 'open' : 'closed', meetings: [{ day: 1, start: 720 + (i % 2) * 10, end: 770 }] });
  const got = await loadStats(fakeDB(load(more)), readFilters(params({ from: '2026-12-01', to: '2026-12-31', term: '1448-2' }), dayStart('2027-06-01')));
  assert.equal(got.sectionGrid.length, 40, 'the grid stops at 40 courses');
  const cell = got.sectionWeek.find((x) => x.day === 1 && x.h === 12);
  const hits = got.sectionMeets.flatMap((c) => c.sections).filter((sec) => sec.meets.some(([day, a, b]) => day === 1 && a < 780 && b > 720));
  assert.ok(cell.all >= 45);
  assert.deepEqual([hits.length, hits.filter((x) => x.status === 'closed').length], [cell.all, cell.closed]);
});

test('every statement only reads', () => {
  for (const name of Object.keys(QUERIES)) {
    const sql = statement(name);
    assert.match(sql, /^WITH\b/);
    assert.doesNotMatch(sql, /\b(INSERT|UPDATE|DELETE|CREATE|DROP|ALTER|PRAGMA|ATTACH)\b/i, name);
  }
  assert.throws(() => readOnly('DELETE FROM visits'));
  assert.throws(() => readOnly('WITH x AS (SELECT 1) DELETE FROM visits'));
});

test('nothing about one student leaves: no browser ids or student keys in the answer', async () => {
  const got = JSON.stringify(await loadStats(DB, readFilters(params({ from: '2026-11-01', to: '2026-12-31' }), dayStart('2027-06-01'))));
  assert.doesNotMatch(got, /aaaaaaaa-0000|k-same|k-\d|"v\d+"/);
});

test('filters from the address are checked', () => {
  const now = dayStart('2026-12-13') + 2 * H;
  assert.deepEqual(readFilters(params({}), now), { from: '2026-11-14', to: '2026-12-13', college: '', major: '', campus: '', term: '', day: '', wd: -1, hour: -1 });
  // The slot picked on a chart: a day inside the range only, a week day 0-6, an hour 0-23.
  assert.deepEqual(['day', 'wd', 'hour'].map((k) => readFilters(params({ day: '2026-12-10', wd: '6', hour: '23' }), now)[k]), ['2026-12-10', 6, 23]);
  assert.deepEqual(['day', 'wd', 'hour'].map((k) => readFilters(params({ day: '2026-10-01', wd: '7', hour: '24' }), now)[k]), ['', -1, -1]);
  assert.deepEqual(['wd', 'hour'].map((k) => readFilters(params({ wd: '-1', hour: '1 OR 1' }), now)[k]), [-1, -1]);
  assert.equal(readFilters(params({ from: '2026-12-10', to: '2026-12-01' }), now).from, '2026-12-01', 'swapped');
  assert.equal(readFilters(params({ from: 'x', to: '2026-12-05' }), now).from, '2026-11-06');
  assert.equal(readFilters(params({ term: "1448-2' OR 1" }), now).term, '', 'a bad term is dropped');
  // A Riyadh day: 21:00 UTC the day before to 20:59:59.999 UTC.
  assert.equal(new Date(dayStart('2026-12-13')).toISOString(), '2026-12-12T21:00:00.000Z');
  assert.equal(new Date(dayEnd('2026-12-13')).toISOString(), '2026-12-13T20:59:59.999Z');
});

test('the page kept in lib/admin-files.js is the one in admin/public (npm run build writes it)', async () => {
  const { adminFilesSource, ADMIN_MODULE } = await import('../tools/admin-files.mjs');
  const { readFileSync } = await import('node:fs');
  assert.equal(readFileSync(ADMIN_MODULE, 'utf8'), adminFilesSource());
});

test('the numbers say when the tables are missing', async () => {
  const empty = fakeDB(new DatabaseSync(':memory:'));
  await assert.rejects(loadStats(empty, readFilters(new URLSearchParams())), /no such table/);
});
