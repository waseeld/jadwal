// Jadwal engine: finds the best clash-free schedules for one student.
// Branch and bound over "option classes" (options with identical times),
// with a lexicographic objective chosen by the student.
import { WEEK_DAYS, LUNCH_WINDOWS, overlaps, anyOverlap, hasFreeRun, expandBusy, cleanDays } from './time.js';

// 'hours' = more hours within the student's range (only matters when the range is wider than one value).
export const DEFAULT_ORDER = ['daysOff', 'gaps', 'hours', 'finishEarly', 'startLate'];
const MAX_HOURS = 30;
// The university leaves 10 minutes between classes; that is not counted as a gap.
const NORMAL_BREAK = 10;

// Idle minutes in one day, not counting normal 10-minute breaks.
function dayGap(list) {
  const sorted = list.slice().sort((a, b) => a.start - b.start);
  let gap = 0, end = sorted[0].end;
  for (let k = 1; k < sorted.length; k++) {
    gap += Math.max(0, sorted[k].start - end - NORMAL_BREAK);
    end = Math.max(end, sorted[k].end);
  }
  return gap;
}

export function defaultPrefs() {
  return {
    modes: {},              // code -> 'required' | 'optional' | 'avoid' (default optional)
    targetHours: 16,        // exact hours, used when minHours/maxHours are not given
    minHours: null,         // hours range, e.g. 12..20 (both inclusive)
    maxHours: null,
    includeClosed: false,
    unlink: false,
    lockedSections: {},     // code -> [section numbers]; course must use one of them
    lockedTeachers: {},     // code -> teacher name; course must use this teacher
    blockedTeachers: [],    // never use these teachers
    excludedSections: {},   // code -> [section numbers]; never use these sections
    offDays: [],            // [1..5] never put a class on these days
    preferOffDays: [],      // [1..5] prefer to keep these days free
    busy: [],               // [{day, start, end}] never put a class here
    lunch: { on: false, slot: 'before', minutes: 30 },
    order: DEFAULT_ORDER.slice(),
  };
}

// ---------- building options ----------

// A course whose sections ALL have no time (e.g. the graduation project) is still taken: it has no
// place in the week, but its hours count. A section without a time in a course that has timed
// sections is left out, since its real time could clash with anything.
export const isTimeless = (course) => course.sections.length > 0 && course.sections.every((s) => s.unknownTime || !s.meetings || !s.meetings.length);

function sectionUsable(sec, prefs, why, timeless = false) {
  if (!timeless && (sec.unknownTime || !sec.meetings || sec.meetings.length === 0)) { why.unknownTime++; return false; }
  if (sec.status === 'closed' && !prefs.includeClosed) { why.closed++; return false; }
  if (sec.instructor && prefs.blockedTeachers.includes(sec.instructor)) { why.blockedTeacher++; return false; }
  if (prefs.offDays && prefs.offDays.length && sec.meetings.some((m) => prefs.offDays.includes(m.day))) { why.offDay++; return false; }
  if (anyOverlap(sec.meetings, prefs.busy)) { why.busy++; return false; }
  return true;
}

function signature(meetings) {
  return meetings
    .map((m) => `${m.day}:${m.start}-${m.end}`)
    .sort()
    .join('|');
}

// Returns { classes, why } for one course.
export function buildCourseOptions(course, prefs) {
  const why = { unknownTime: 0, closed: 0, blockedTeacher: 0, offDay: 0, busy: 0, locked: 0, innerClash: 0, excluded: 0, noLab: 0 };
  const timeless = isTimeless(course);
  // Sections the student left out on the Data page are never used (a theory left out takes its practicals with it).
  const excluded = (prefs.excludedSections || {})[course.code] || [];
  const usable = course.sections.filter((s) => {
    if (excluded.includes(s.number)) { why.excluded++; return false; }
    return sectionUsable(s, prefs, why, timeless);
  });
  const theories = usable.filter((s) => s.type !== 'practical');
  const practicals = usable.filter((s) => s.type === 'practical');
  const hasPracticals = course.sections.some((s) => s.type === 'practical');
  const hasTheories = course.sections.some((s) => s.type !== 'practical');

  const options = [];
  const add = (sections, unlinked) => {
    const meetings = sections.flatMap((s) => s.meetings);
    if (sections.length === 2 && anyOverlap(sections[0].meetings, sections[1].meetings)) { why.innerClash++; return; }
    let staff = unlinked ? 1 : 0;
    for (const s of sections) if (s.status === 'closed') staff++;
    options.push({ sections, meetings, staff, unlinked });
  };

  if (timeless) {
    // No times to pair by: each theory alone stands for the course (or each section, if all are practical).
    for (const s of hasTheories ? theories : usable) add([s], false);
  } else if (!hasPracticals || !hasTheories) {
    for (const s of usable) add([s], false);
  } else {
    for (const t of theories) {
      const linked = practicals.filter((p) => p.linkedTo === t.number);
      const allLinked = course.sections.filter((p) => p.type === 'practical' && p.linkedTo === t.number);
      if (prefs.unlink) {
        for (const p of practicals) add([t, p], p.linkedTo !== t.number);
      } else if (allLinked.length === 0) {
        // The course has labs but none is linked to this theory: taking it alone would leave the
        // student without a lab, so it is not offered (the student can pin the right pair instead).
        why.noLab++;
      } else {
        for (const p of linked) add([t, p], false);
      }
    }
  }

  // Locks
  const lockedNums = prefs.lockedSections[course.code];
  const lockedTeacher = prefs.lockedTeachers[course.code];
  const kept = options.filter((o) => {
    const okSec = !lockedNums || lockedNums.length === 0 || o.sections.some((s) => lockedNums.includes(s.number));
    const okTeacher = !lockedTeacher || o.sections.some((s) => s.instructor === lockedTeacher);
    if (!okSec || !okTeacher) { why.locked++; return false; }
    return true;
  });

  // Group options with identical times into one class.
  const bySig = new Map();
  for (const o of kept) {
    const sig = signature(o.meetings);
    if (!bySig.has(sig)) bySig.set(sig, { sig, meetings: o.meetings, members: [], staff: Infinity });
    const c = bySig.get(sig);
    c.members.push(o);
    c.staff = Math.min(c.staff, o.staff);
  }
  const classes = [...bySig.values()];
  for (const c of classes) c.members.sort((a, b) => a.staff - b.staff);
  return { classes, why };
}

// ---------- metrics ----------

function dayStats(dayIntervals, lunchMinutes = 0, preferSet = null) {
  // dayIntervals: Map day -> [{start,end}]. Lunch time inside a day is not counted as a gap.
  let used = 0, prefUsed = 0, ends = 0, startCost = 0, gaps = 0;
  for (const [day, list] of dayIntervals) {
    if (list.length === 0) continue;
    used++;
    if (preferSet && preferSet.has(day)) prefUsed++;
    let first = Infinity, last = -Infinity;
    for (const it of list) { first = Math.min(first, it.start); last = Math.max(last, it.end); }
    ends += last;
    startCost += 1440 - first;
    gaps += Math.max(0, dayGap(list) - lunchMinutes);
  }
  return { used, prefUsed, ends, startCost, gaps };
}

function objective(order, stats, staff, hours, hasPrefer = false) {
  const vals = {
    hours: -hours,                 // more hours first
    daysOff: stats.used,           // fewer attendance days = more days off
    gaps: stats.gaps,
    finishEarly: stats.ends,
    startLate: stats.startCost,
  };
  return hasPrefer ? [stats.prefUsed, ...order.map((k) => vals[k]), staff] : [...order.map((k) => vals[k]), staff];
}

// Lower bound for any completion of a partial schedule.
// Gaps: a day's gap can shrink by at most the class minutes still addable on that day.
function boundVector(order, days, staff, lunchMinutes, addable, mostHours, preferSet = null) {
  let used = 0, prefUsed = 0, ends = 0, startCost = 0, gaps = 0;
  for (const [day, list] of days) {
    if (list.length === 0) continue;
    used++;
    if (preferSet && preferSet.has(day)) prefUsed++;
    let first = Infinity, last = -Infinity;
    for (const it of list) { first = Math.min(first, it.start); last = Math.max(last, it.end); }
    ends += last;
    startCost += 1440 - first;
    const a = addable[day];
    gaps += a ? Math.max(0, dayGap(list) - lunchMinutes - a.minutes - NORMAL_BREAK * a.count) : Math.max(0, dayGap(list) - lunchMinutes);
  }
  const vals = { hours: -mostHours, daysOff: used, gaps, finishEarly: ends, startLate: startCost };
  return preferSet && preferSet.size ? [prefUsed, ...order.map((k) => vals[k]), staff] : [...order.map((k) => vals[k]), staff];
}

function cmp(a, b) {
  for (let i = 0; i < a.length; i++) if (a[i] !== b[i]) return a[i] - b[i];
  return 0;
}

// ---------- search ----------

function prepare(input) {
  const prefs = { ...defaultPrefs(), ...(input.prefs || {}) };
  prefs.busy = expandBusy(prefs.busy);
  prefs.offDays = cleanDays(prefs.offDays);
  prefs.preferOffDays = cleanDays(prefs.preferOffDays).filter((d) => !prefs.offDays.includes(d));
  prefs.order = (prefs.order && prefs.order.length ? prefs.order : DEFAULT_ORDER).filter((k) => DEFAULT_ORDER.includes(k));
  // Saved wishes from before the hours range have no 'hours' goal: it goes third, like the default.
  if (!prefs.order.includes('hours')) prefs.order.splice(Math.min(2, prefs.order.length), 0, 'hours');
  for (const k of DEFAULT_ORDER) if (!prefs.order.includes(k)) prefs.order.push(k);
  // The hours range; without one, exactly targetHours.
  const lo = Number.isInteger(prefs.minHours) ? prefs.minHours : prefs.targetHours;
  const hi = Number.isInteger(prefs.maxHours) ? prefs.maxHours : prefs.targetHours;
  prefs.range = { lo: Math.min(lo, hi), hi: Math.max(lo, hi) };
  const courses = input.courses.filter((c) => (prefs.modes[c.code] || 'optional') !== 'avoid');
  const items = courses.map((c) => {
    const { classes, why } = buildCourseOptions(c, prefs);
    return { course: c, required: prefs.modes[c.code] === 'required', classes, why };
  });
  return { prefs, items };
}

function search(prefs, items, { range, topK, deadline, firstOnly }) {
  const { lo, hi } = range;
  const lunch = prefs.lunch && prefs.lunch.on ? prefs.lunch : null;
  const win = lunch ? LUNCH_WINDOWS[lunch.slot] || LUNCH_WINDOWS.before : null;
  const lunchMinutes = lunch ? lunch.minutes : 0;
  const preferSet = prefs.preferOffDays && prefs.preferOffDays.length ? new Set(prefs.preferOffDays) : null;

  // Order: required first, then fewest classes.
  const order = items.slice().sort((a, b) => (b.required - a.required) || (a.classes.length - b.classes.length));
  const n = order.length;
  // Max hours still addable from index i on (for pruning on target).
  const maxFrom = new Array(n + 1).fill(0);
  const reqFrom = new Array(n + 1).fill(0);
  for (let i = n - 1; i >= 0; i--) {
    const h = order[i].course.hours || 0;
    maxFrom[i] = maxFrom[i + 1] + (order[i].classes.length ? h : 0);
    reqFrom[i] = reqFrom[i + 1] + (order[i].required ? h : 0);
  }

  // addFrom[i][day] = most class minutes courses i..n-1 could still add on that day.
  const addFrom = new Array(n + 1);
  addFrom[n] = {};
  for (let i = n - 1; i >= 0; i--) {
    const most = {};
    for (const cls of order[i].classes) {
      const per = {};
      for (const m of cls.meetings) {
        per[m.day] = per[m.day] || { minutes: 0, count: 0 };
        per[m.day].minutes += m.end - m.start; per[m.day].count++;
      }
      for (const d in per) {
        const cur = most[d] || { minutes: 0, count: 0 };
        most[d] = { minutes: Math.max(cur.minutes, per[d].minutes), count: Math.max(cur.count, per[d].count) };
      }
    }
    const acc = {};
    for (const d in addFrom[i + 1]) acc[d] = { ...addFrom[i + 1][d] };
    for (const d in most) {
      const cur = acc[d] || { minutes: 0, count: 0 };
      acc[d] = { minutes: cur.minutes + most[d].minutes, count: cur.count + most[d].count };
    }
    addFrom[i] = acc;
  }

  const days = new Map(WEEK_DAYS.map((d) => [d, []]));
  const chosen = new Array(n).fill(null);
  const results = [];
  let nodes = 0, timedOut = false, staff = 0, hours = 0;

  const lunchOk = (day) => {
    if (!lunch) return true;
    const list = days.get(day);
    if (!list || list.length === 0) return true;
    const occupied = list.concat(prefs.busy.filter((b) => b.day === day));
    return hasFreeRun(occupied, win, lunch.minutes);
  };

  const worst = () => (results.length < topK ? null : results[results.length - 1].obj);

  function place(cls) {
    const touched = new Set();
    const added = [];
    for (const m of cls.meetings) {
      const list = days.get(m.day);
      let bad = !list; // day outside Sun-Thu
      if (!bad) for (const it of list) if (it.start < m.end && m.start < it.end) { bad = true; break; }
      if (bad) { for (const [l, x] of added) l.splice(l.indexOf(x), 1); return null; }
      const x = { start: m.start, end: m.end };
      list.push(x); added.push([list, x]); touched.add(m.day);
    }
    return touched;
  }
  function unplace(cls) {
    for (const m of cls.meetings) {
      const list = days.get(m.day);
      const i = list.findIndex((it) => it.start === m.start && it.end === m.end);
      list.splice(i, 1);
    }
  }

  function record() {
    const stats = dayStats(days, lunchMinutes, preferSet);
    const obj = objective(prefs.order, stats, staff, hours, !!preferSet);
    const w = worst();
    if (w && cmp(obj, w) >= 0) return;
    const pick = chosen.map((c, i) => (c ? { item: order[i], cls: c } : null)).filter(Boolean);
    results.push({ obj, stats, staff, hours, pick });
    results.sort((a, b) => cmp(a.obj, b.obj));
    if (results.length > topK) results.pop();
  }

  function dfs(i) {
    if (++nodes % 512 === 0 && Date.now() > deadline) { timedOut = true; throw new Error('timeout'); }
    if (firstOnly && results.length) return;
    // Hours pruning
    if (hours + reqFrom[i] > hi) return;
    if (hours + maxFrom[i] < lo) return;
    if (i === n) {
      if (hours >= lo) record();
      return;
    }
    const w = worst();
    if (w && cmp(boundVector(prefs.order, days, staff, lunchMinutes, addFrom[i], Math.min(hi, hours + maxFrom[i]), preferSet), w) > 0) return;

    const it = order[i];
    const h = it.course.hours || 0;
    // Try classes that avoid preferred off days and add the fewest new days first, to find good schedules early.
    const ranked = it.classes
      .map((cls) => {
        let fresh = 0, prefFresh = 0;
        const seen = new Set();
        for (const m of cls.meetings) if (!seen.has(m.day)) {
          seen.add(m.day);
          if (days.get(m.day) && days.get(m.day).length === 0) {
            fresh++;
            if (preferSet && preferSet.has(m.day)) prefFresh++;
          }
        }
        return [prefFresh, fresh, cls];
      })
      .sort((a, b) => a[0] - b[0] || a[1] - b[1])
      .map((x) => x[2]);
    for (const cls of ranked) {
      const touched = place(cls);
      if (!touched) continue;
      let ok = true;
      for (const d of touched) if (!lunchOk(d)) { ok = false; break; }
      if (ok) {
        chosen[i] = cls; staff += cls.staff; hours += h;
        dfs(i + 1);
        chosen[i] = null; staff -= cls.staff; hours -= h;
      }
      unplace(cls);
      if (firstOnly && results.length) return;
    }
    if (!it.required) dfs(i + 1); // skip this optional course
  }

  try { dfs(0); } catch (e) { if (e.message !== 'timeout') throw e; }
  return { results, timedOut, nodes };
}

// ---------- diagnosis ----------

function feasible(prefs, items, range, ms) {
  const r = search(prefs, items, { range, topK: 1, deadline: Date.now() + ms, firstOnly: true });
  return r.results.length ? true : r.timedOut ? null : false;
}

function diagnose(input, prefs, items) {
  const reasons = [];
  const range = prefs.range;

  // 0. The required courses alone have more hours than the student allows.
  const required = items.filter((it) => it.required).reduce((s, it) => s + (it.course.hours || 0), 0);
  if (required > range.hi) return [{ kind: 'requiredHours', hours: required, max: range.hi }];

  // 1. Required courses with no usable section.
  for (const it of items) {
    if (it.required && it.classes.length === 0) {
      reasons.push({ kind: 'noSection', code: it.course.code, name: it.course.name, why: it.why });
    }
  }
  if (reasons.length) return reasons;

  // 2. Pairs of required courses that always clash.
  const req = items.filter((i) => i.required);
  for (let a = 0; a < req.length; a++) {
    for (let b = a + 1; b < req.length; b++) {
      const always = req[a].classes.every((x) => req[b].classes.every((y) => anyOverlap(x.meetings, y.meetings)));
      if (always) reasons.push({ kind: 'alwaysClash', codes: [req[a].course.code, req[b].course.code] });
    }
  }
  if (reasons.length) return reasons;

  // 3. Hours: which totals are possible with the other rules?
  if (feasible(prefs, items, range, 400) === false) {
    const possible = [];
    for (let t = 1; t <= MAX_HOURS; t++) if ((t < range.lo || t > range.hi) && feasible(prefs, items, { lo: t, hi: t }, 150)) possible.push(t);
    if (possible.length) reasons.push({ kind: 'targetHours', target: range.lo === range.hi ? range.lo : `${range.lo}–${range.hi}`, possible });
  }

  // 4. Try turning off one rule at a time.
  const tries = [
    ['lunch', { lunch: { ...prefs.lunch, on: false } }],
    ['offDays', { offDays: [] }],
    ['busy', { busy: [] }],
    ['lockedSections', { lockedSections: {} }],
    ['lockedTeachers', { lockedTeachers: {} }],
    ['blockedTeachers', { blockedTeachers: [] }],
    ['excludedSections', { excludedSections: {} }],
    ['closedSections', { includeClosed: true }],
    ['linking', { unlink: true }],
  ];
  for (const [rule, change] of tries) {
    const p2 = { ...prefs, ...change };
    if (JSON.stringify(change[Object.keys(change)[0]]) === JSON.stringify(prefs[Object.keys(change)[0]])) continue;
    const { items: it2 } = prepare({ courses: input.courses, prefs: p2 });
    if (feasible(p2, it2, range, 400)) reasons.push({ kind: 'blockingRule', rule });
  }
  if (!reasons.length) reasons.push({ kind: 'combination' });
  return reasons;
}

// ---------- public ----------

function describe(res) {
  const courses = res.pick.map(({ item, cls }) => ({
    code: item.course.code,
    name: item.course.name,
    hours: item.course.hours,
    // No time: shown beside the week, not in it.
    timeless: isTimeless(item.course),
    // The lab/theory link of this course was guessed from a mixed row order (see linkPracticals).
    linkUnsure: item.course.sections.some((s) => s.linkUnsure),
    meetings: cls.meetings,
    // Each choice = one way to register these exact times.
    choices: cls.members.map((m) => ({
      sections: m.sections.map((s) => ({ number: s.number, type: s.type, instructor: s.instructor, status: s.status })),
      staffHelp: m.staff > 0,
      unlinked: m.unlinked,
    })),
  }));
  const staffRequests = [];
  for (const c of courses) {
    const best = c.choices[0];
    if (!best.staffHelp) continue;
    for (const s of best.sections) if (s.status === 'closed') staffRequests.push({ kind: 'closed', code: c.code, number: s.number });
    if (best.unlinked) staffRequests.push({ kind: 'unlinked', code: c.code, numbers: best.sections.map((s) => s.number) });
  }
  return {
    metrics: {
      daysOff: WEEK_DAYS.length - res.stats.used,
      attendanceDays: res.stats.used,
      gapMinutes: res.stats.gaps,
      hours: res.hours,
    },
    needsStaff: staffRequests.length > 0,
    staffRequests,
    courses,
  };
}

export function solve(input, { timeMs = 2000, topK = 10, diagnose: explain = true } = {}) {
  const started = Date.now();
  if (!input || !Array.isArray(input.courses)) return { status: 'invalid', reasons: [{ kind: 'badInput' }] };
  const { prefs, items } = prepare(input);
  if (!(prefs.range.lo >= 1 && prefs.range.hi <= MAX_HOURS)) {
    return { status: 'invalid', reasons: [{ kind: 'targetRange', max: MAX_HOURS }] };
  }
  const unknownTime = [];
  for (const c of input.courses) if (!isTimeless(c)) for (const s of c.sections) if (s.unknownTime) unknownTime.push({ code: c.code, number: s.number });

  const r = search(prefs, items, { range: prefs.range, topK, deadline: started + timeMs, firstOnly: false });
  const out = {
    complete: !r.timedOut,
    searchMs: Date.now() - started,
    nodes: r.nodes,
    unknownTime,
    results: r.results.map(describe),
  };
  if (out.results.length) return { status: 'ok', ...out };
  if (r.timedOut) return { status: 'timeout', ...out };
  return { status: 'none', ...out, reasons: explain ? diagnose(input, prefs, items) : [] };
}
