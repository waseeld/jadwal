// Stress cases: the made-up portal page at the import limits (tools/make-stress.mjs), student
// scenarios on it, and a full checker that recomputes every rule from the page itself.
// Used by test/stress.test.js and tools/stress-report.mjs.
import { readFileSync } from 'node:fs';
import { parseHTML } from 'linkedom';
import { parsePortal } from '../public/import/parse.js';
import { cleanInput } from '../public/engine/clean.js';
import { solve } from '../public/engine/solve.js';

const WEEK = [1, 2, 3, 4, 5];
const LUNCH = { before: [600, 720], after: [720, 825] };
const t = (s) => { const [h, m] = s.split(':').map(Number); return h * 60 + m; };

export function loadStress(file = 'stress-portal.html') {
  const html = readFileSync(new URL('./fixtures/' + file, import.meta.url), 'utf8');
  const parsed = parsePortal(parseHTML(html).document);
  return { html, parsed, input: cleanInput({ courses: parsed.courses }) };
}

// Course codes by what they are, so scenarios read like students.
export function roles(courses) {
  const has = (c, type) => c.sections.some((s) => s.type === type);
  const timeless = courses.filter((c) => c.sections.every((s) => !s.meetings.length));
  const labs = courses.filter((c) => has(c, 'practical') && has(c, 'theory'));
  return {
    all: courses.map((c) => c.code),
    timeless: timeless.map((c) => c.code),
    labs: labs.map((c) => c.code),
    unsure: labs.filter((c) => c.linkUnsure).map((c) => c.code),
    sure: labs.filter((c) => !c.linkUnsure).map((c) => c.code),
    long: courses.filter((c) => c.sections.some((s) => s.meetings.length > 8)).map((c) => c.code),
    plain: courses.filter((c) => !has(c, 'practical') && !timeless.includes(c) && !c.sections.some((s) => s.meetings.length > 4)).map((c) => c.code),
    hours: Object.fromEntries(courses.map((c) => [c.code, c.hours])),
  };
}

const busyDays = (days, from, to) => days.map((day) => ({ day, start: t(from), end: t(to) }));

// Student scenarios. expect: 'ok' (a schedule must come out), 'none' (no schedule, with reasons), or 'any'.
export function scenarios(courses) {
  const r = roles(courses);
  const req = (codes) => Object.fromEntries(codes.map((c) => [c, 'required']));
  const sumH = (codes) => codes.reduce((s, c) => s + r.hours[c], 0);
  const teachers = [...new Set(courses.flatMap((c) => c.sections.map((s) => s.instructor)).filter(Boolean))];
  const first = (code, n = 1, type = 'theory') => courses.find((c) => c.code === code).sections.filter((s) => s.type === type && s.meetings.length).slice(0, n).map((s) => s.number);
  const eight = r.plain.slice(0, 8);
  // Two plain courses pinned to sections at the same time: they can never go together.
  const clashPair = (() => {
    for (const a of r.plain) for (const b of r.plain) {
      if (a >= b) continue;
      const A = courses.find((c) => c.code === a).sections.find((s) => s.meetings.length);
      const B = courses.find((c) => c.code === b).sections.find((s) => s.meetings.length && s.meetings.some((m) => A.meetings.some((x) => x.day === m.day && x.start < m.end && m.start < x.end)));
      if (B) return { codes: [a, b], lock: { [a]: [A.number], [b]: [B.number] } };
    }
    return null;
  })();
  return [
    { id: 'default', title: 'طالب جديد: 16 ساعة، لا شيء إجباري', prefs: { targetHours: 16 }, expect: 'ok' },
    { id: 'full-30', title: 'عبء كامل: 30 ساعة، 8 مقررات إجبارية', prefs: { targetHours: 30, modes: req(eight) }, expect: 'ok' },
    { id: 'range-12-18', title: 'مدى ساعات 12 إلى 18', prefs: { minHours: 12, maxHours: 18 }, expect: 'ok' },
    { id: 'range-1-30', title: 'أي عدد ساعات (1 إلى 30)', prefs: { minHours: 1, maxHours: 30 }, expect: 'ok' },
    { id: 'hours-first', title: 'أكثر ساعات أولاً (12 إلى 30)', prefs: { minHours: 12, maxHours: 30, order: ['hours', 'daysOff', 'gaps', 'finishEarly', 'startLate'] }, expect: 'ok' },
    { id: 'graduating', title: 'متخرج: مشروع التخرج والتدريب إجباريان + 18 ساعة', prefs: { targetHours: 18, modes: req(r.timeless) }, expect: 'ok' },
    { id: 'evening-job', title: 'يعمل مساءً: مشغول 13:00 إلى 18:00 كل يوم', prefs: { targetHours: 15, busy: busyDays(WEEK, '13:00', '18:00') }, expect: 'ok' },
    { id: 'morning-job', title: 'يعمل صباحاً: مشغول 08:00 إلى 12:00 من الأحد إلى الأربعاء', prefs: { targetHours: 14, busy: busyDays([1, 2, 3, 4], '08:00', '12:00') }, expect: 'ok' },
    { id: 'lunch-before-60', title: 'غداء ساعة قبل 12', prefs: { targetHours: 18, lunch: { on: true, slot: 'before', minutes: 60 } }, expect: 'ok' },
    { id: 'lunch-after-40', title: 'غداء 40 دقيقة بعد 12', prefs: { targetHours: 18, lunch: { on: true, slot: 'after', minutes: 40 } }, expect: 'ok' },
    { id: 'lunch-busy', title: 'غداء + عمل مساءً + 6 إجبارية', prefs: { targetHours: 16, modes: req(r.plain.slice(0, 6)), lunch: { on: true, slot: 'before', minutes: 30 }, busy: busyDays(WEEK, '15:00', '22:00') }, expect: 'any' },
    { id: 'closed-unlink', title: 'يقبل الشعب المغلقة وفك الربط', prefs: { targetHours: 18, includeClosed: true, unlink: true, modes: req(r.labs.slice(0, 3)) }, expect: 'ok' },
    { id: 'labs-sure', title: 'كل مقررات العملي المرتبة إجبارية', prefs: { targetHours: sumH(r.sure.slice(0, 5)), modes: req(r.sure.slice(0, 5)) }, expect: 'any' },
    { id: 'labs-unsure', title: 'مقررات العملي الملخبطة إجبارية', prefs: { minHours: sumH(r.unsure), maxHours: 30, modes: req(r.unsure) }, expect: 'any' },
    { id: 'long-courses', title: 'الإنجليزي (15 محاضرة) والقراءات إجبارية', prefs: { minHours: sumH(r.long), maxHours: 30, modes: req(r.long) }, expect: 'any' },
    { id: 'locks', title: 'يثبت شعباً ويحجب دكاترة ويستبعد شعباً', prefs: {
      targetHours: 16,
      modes: req(r.plain.slice(0, 4)),
      lockedSections: { [r.plain[0]]: first(r.plain[0], 3), [r.labs[0]]: first(r.labs[0], 2) },
      lockedTeachers: { [r.plain[1]]: courses.find((c) => c.code === r.plain[1]).sections.find((s) => s.instructor).instructor },
      blockedTeachers: teachers.slice(0, 3),
      excludedSections: { [r.plain[2]]: first(r.plain[2], 10) },
    }, expect: 'any' },
    { id: 'avoid-most', title: 'يتجنب كل المقررات إلا 6', prefs: { minHours: 1, maxHours: 30, modes: Object.fromEntries(r.all.map((c, i) => [c, r.plain.slice(0, 6).includes(c) ? 'optional' : 'avoid'])) }, expect: 'ok' },
    { id: 'finish-early', title: 'ينهي مبكراً أولاً', prefs: { targetHours: 16, order: ['finishEarly', 'daysOff', 'gaps', 'hours', 'startLate'] }, expect: 'ok' },
    { id: 'start-late', title: 'يبدأ متأخراً أولاً', prefs: { targetHours: 16, order: ['startLate', 'gaps', 'daysOff', 'hours', 'finishEarly'] }, expect: 'ok' },
    { id: 'gaps-first', title: 'أقل فراغات أولاً', prefs: { targetHours: 20, order: ['gaps', 'daysOff', 'hours', 'finishEarly', 'startLate'] }, expect: 'ok' },
    { id: 'clash-pair', title: 'مستحيل: مقرران إجباريان مثبتان على نفس الوقت', prefs: { targetHours: 12, modes: req(clashPair.codes), lockedSections: clashPair.lock }, expect: 'none' },
    { id: 'too-many-hours', title: 'مستحيل: إجباري أكثر من 30 ساعة', prefs: { targetHours: 30, modes: req(r.plain.slice(0, 16)) }, expect: 'none' },
    { id: 'all-required', title: 'مستحيل: كل الـ40 مقرراً إجبارية', prefs: { targetHours: 30, modes: req(r.all) }, expect: 'none' },
    { id: 'busy-all-week', title: 'مستحيل: مشغول كل الأسبوع', prefs: { targetHours: 12, busy: busyDays(WEEK, '07:00', '23:00') }, expect: 'none' },
    { id: 'hours-unreachable', title: 'مستحيل: 30 ساعة مع غداء ساعة وعمل صباحي', prefs: { targetHours: 30, busy: busyDays(WEEK, '08:00', '11:00'), lunch: { on: true, slot: 'after', minutes: 60 } }, expect: 'any' },
  ];
}

// Random students for fuzzing.
export function randomPrefs(courses, seed) {
  let x = seed >>> 0;
  const r = () => { x = (x * 1664525 + 1013904223) >>> 0; return x / 2 ** 32; };
  const codes = courses.map((c) => c.code);
  const modes = {};
  for (const c of codes) { const v = r(); if (v < 0.08) modes[c] = 'required'; else if (v < 0.3) modes[c] = 'avoid'; }
  const lo = 6 + Math.floor(r() * 16);
  const hi = r() < 0.5 ? lo : Math.min(30, lo + Math.floor(r() * 8));
  const busy = [];
  for (let k = Math.floor(r() * 4); k > 0; k--) { const day = 1 + Math.floor(r() * 5); const s = 480 + 30 * Math.floor(r() * 20); busy.push({ day, start: s, end: s + 60 + 30 * Math.floor(r() * 6) }); }
  const teachers = [...new Set(courses.flatMap((c) => c.sections.map((s) => s.instructor)).filter(Boolean))];
  const goals = ['daysOff', 'gaps', 'hours', 'finishEarly', 'startLate'].sort(() => r() - 0.5);
  return {
    modes, minHours: lo, maxHours: hi, busy,
    includeClosed: r() < 0.25, unlink: r() < 0.15,
    blockedTeachers: r() < 0.3 ? [teachers[Math.floor(r() * teachers.length)]] : [],
    lunch: { on: r() < 0.35, slot: r() < 0.5 ? 'before' : 'after', minutes: [30, 40, 60][Math.floor(r() * 3)] },
    order: r() < 0.6 ? undefined : goals,
  };
}

// ---------- independent checker ----------

const clash = (a, b) => a.day === b.day && a.start < b.end && b.start < a.end;
const sig = (ms) => ms.map((m) => `${m.day}:${m.start}-${m.end}`).sort().join('|');

function dayFacts(meetings, lunchMinutes) {
  let used = 0, gaps = 0, ends = 0, starts = 0;
  for (const d of WEEK) {
    const list = meetings.filter((m) => m.day === d).sort((a, b) => a.start - b.start);
    if (!list.length) continue;
    used++;
    let g = 0, end = list[0].end;
    for (const m of list.slice(1)) { g += Math.max(0, m.start - end - 10); end = Math.max(end, m.end); }
    gaps += Math.max(0, g - lunchMinutes);
    ends += Math.max(...list.map((m) => m.end));
    starts += 1440 - Math.min(...list.map((m) => m.start));
  }
  return { used, gaps, ends, starts };
}

function freeRun(busy, [ws, we], minutes) {
  let cur = ws;
  for (const b of busy.filter((b) => b.start < we && b.end > ws).sort((a, b) => a.start - b.start)) {
    if (b.start - cur >= minutes) return true;
    cur = Math.max(cur, b.end);
  }
  return we - cur >= minutes;
}

// The goal values of one schedule, in the student's order (lower is better).
export function goalVector(order, meetings, hours, lunchMinutes) {
  const f = dayFacts(meetings, lunchMinutes);
  const v = { daysOff: f.used, gaps: f.gaps, hours: -hours, finishEarly: f.ends, startLate: f.starts };
  return order.map((k) => v[k]);
}

export function fullPrefs(p) {
  const order = (p.order && p.order.length ? p.order : ['daysOff', 'gaps', 'hours', 'finishEarly', 'startLate']).slice();
  if (!order.includes('hours')) order.splice(2, 0, 'hours');
  for (const k of ['daysOff', 'gaps', 'hours', 'finishEarly', 'startLate']) if (!order.includes(k)) order.push(k);
  const lo = p.minHours ?? p.targetHours ?? 16, hi = p.maxHours ?? p.targetHours ?? 16;
  return {
    modes: {}, busy: [], lockedSections: {}, lockedTeachers: {}, blockedTeachers: [], excludedSections: {},
    includeClosed: false, unlink: false, lunch: { on: false, slot: 'before', minutes: 30 }, ...p,
    order, lo: Math.min(lo, hi), hi: Math.max(lo, hi),
  };
}

// Checks one result against the page as read (raw = parsePortal courses, before any trimming).
// Returns a list of problems (empty = fine).
export function checkResult(res, raw, prefsIn) {
  const p = fullPrefs(prefsIn);
  const bad = [];
  const all = [];
  let hours = 0;
  const codes = new Set();
  const keyParts = [];
  for (const c of res.courses) {
    const src = raw.find((x) => x.code === c.code);
    if (!src) { bad.push(`unknown course ${c.code}`); continue; }
    if (codes.has(c.code)) bad.push(`course twice ${c.code}`);
    codes.add(c.code);
    hours += src.hours;
    const mode = p.modes[c.code] || 'optional';
    if (mode === 'avoid') bad.push(`avoided course used ${c.code}`);
    const timeless = src.sections.every((s) => !s.meetings.length);
    const hasLab = src.sections.some((s) => s.type === 'practical');
    const hasTh = src.sections.some((s) => s.type !== 'practical');
    if (!c.choices.length) bad.push(`no choice ${c.code}`);
    let first = null;
    for (const [ci, ch] of c.choices.entries()) {
      const secs = ch.sections.map((s) => src.sections.find((x) => x.number === s.number && x.type === s.type));
      if (secs.some((s) => !s)) { bad.push(`unknown section in ${c.code}`); continue; }
      const ms = secs.flatMap((s) => s.meetings);
      if (ci === 0) first = ms;
      else if (sig(ms) !== sig(first)) bad.push(`choices of ${c.code} differ in time`);
      if (ci === 0 && sig(ms) !== sig(c.meetings)) bad.push(`shown times of ${c.code} are not its sections' times (${c.meetings.length} shown, ${ms.length} real)`);
      for (const s of secs) {
        if (s.status !== 'open' && !p.includeClosed) bad.push(`closed section used ${c.code}/${s.number}`);
        if (s.instructor && p.blockedTeachers.includes(s.instructor)) bad.push(`blocked teacher ${c.code}/${s.number}`);
        if ((p.excludedSections[c.code] || []).includes(s.number)) bad.push(`excluded section used ${c.code}/${s.number}`);
        if (!timeless && !s.meetings.length) bad.push(`section with no time placed ${c.code}/${s.number}`);
      }
      const lock = p.lockedSections[c.code];
      if (lock && lock.length && !secs.some((s) => lock.includes(s.number))) bad.push(`lock broken ${c.code}`);
      const lt = p.lockedTeachers[c.code];
      if (lt && !secs.some((s) => s.instructor === lt)) bad.push(`teacher lock broken ${c.code}`);
      if (!timeless && hasLab && hasTh) {
        const th = secs.filter((s) => s.type === 'theory'), lab = secs.filter((s) => s.type === 'practical');
        if (th.length !== 1 || lab.length !== 1) bad.push(`lab course ${c.code} not one lecture + one lab`);
        else {
          const linked = lab[0].linkedTo === th[0].number;
          if (!linked && !p.unlink) bad.push(`unlinked pair without permission ${c.code}`);
          if (!linked !== !!ch.unlinked) bad.push(`unlinked flag wrong ${c.code}`);
        }
      } else if (secs.length !== 1) bad.push(`${c.code} should be one section`);
      if (timeless && ms.length) bad.push(`timeless course has times ${c.code}`);
    }
    if (c.choices.length) {
      const ms = c.choices[0].sections.flatMap((s) => src.sections.find((x) => x.number === s.number && x.type === s.type)?.meetings || []);
      all.push(...ms);
      keyParts.push(c.code + '=' + (ms.length ? sig(ms) : c.choices[0].sections.map((s) => s.number).join()));
    }
  }
  for (const [code, mode] of Object.entries(p.modes)) if (mode === 'required' && !codes.has(code)) bad.push(`required course missing ${code}`);
  for (let i = 0; i < all.length; i++) for (let j = i + 1; j < all.length; j++) if (clash(all[i], all[j])) { bad.push(`clash on day ${all[i].day}`); i = all.length; break; }
  for (const m of all) if (m.day < 1 || m.day > 5) bad.push('class outside Sunday-Thursday');
  for (const m of all) for (const b of p.busy) if (clash(m, b)) { bad.push('class in a busy time'); break; }
  if (hours < p.lo || hours > p.hi) bad.push(`hours ${hours} outside ${p.lo}-${p.hi}`);
  if (hours !== res.metrics.hours) bad.push('hours shown wrong');
  const lunchMin = p.lunch.on ? p.lunch.minutes : 0;
  if (p.lunch.on) for (const d of WEEK) {
    const day = all.filter((m) => m.day === d);
    if (day.length && !freeRun(day.concat(p.busy.filter((b) => b.day === d)), LUNCH[p.lunch.slot], p.lunch.minutes)) bad.push(`no lunch on day ${d}`);
  }
  const f = dayFacts(all, lunchMin);
  if (5 - f.used !== res.metrics.daysOff) bad.push(`days off shown ${res.metrics.daysOff}, real ${5 - f.used}`);
  if (f.gaps !== res.metrics.gapMinutes) bad.push(`gaps shown ${res.metrics.gapMinutes}, real ${f.gaps}`);
  return { bad, vector: goalVector(p.order, all, hours, lunchMin), key: keyParts.sort().join(' ') };
}

// Checks a whole answer: every result, order best-first, no two identical.
export function checkAnswer(out, raw, prefs) {
  const problems = [];
  let prev = null;
  const seen = new Set();
  for (const [i, res] of (out.results || []).entries()) {
    const { bad, vector, key } = checkResult(res, raw, prefs);
    for (const b of bad) problems.push(`#${i + 1}: ${b}`);
    if (prev && cmp(vector, prev) < 0) problems.push(`#${i + 1} is better than #${i} but ranked lower`);
    if (seen.has(key)) problems.push(`#${i + 1} repeats an earlier schedule`);
    seen.add(key); prev = vector;
  }
  return problems;
}

export const cmp = (a, b) => { for (let i = 0; i < a.length; i++) if (a[i] !== b[i]) return a[i] - b[i]; return 0; };

// ---------- brute force (small cases only) ----------

// Every possible schedule, the best goal vector. Courses = cleaned input courses (few, small).
export function bruteBest(courses, prefsIn) {
  const p = fullPrefs(prefsIn);
  const list = courses.filter((c) => (p.modes[c.code] || 'optional') !== 'avoid').map((c) => {
    const ok = (s) => s.meetings.length && (p.includeClosed || s.status === 'open') && !p.busy.some((b) => s.meetings.some((m) => clash(m, b)));
    const th = c.sections.filter((s) => s.type === 'theory' && ok(s)), lab = c.sections.filter((s) => s.type === 'practical' && ok(s));
    const hasLab = c.sections.some((s) => s.type === 'practical');
    const opts = hasLab ? th.flatMap((x) => lab.filter((l) => l.linkedTo === x.number).map((l) => [...x.meetings, ...l.meetings])) : th.map((x) => x.meetings);
    return { c, opts: opts.filter((ms) => !ms.some((a, i) => ms.slice(i + 1).some((b) => clash(a, b)))) };
  });
  let best = null;
  const pick = [];
  const lunchMin = p.lunch.on ? p.lunch.minutes : 0;
  const rec = (i, hours) => {
    if (i === list.length) {
      if (hours < p.lo || hours > p.hi) return;
      const all = pick.flat();
      if (p.lunch.on) for (const d of WEEK) {
        const day = all.filter((m) => m.day === d);
        if (day.length && !freeRun(day.concat(p.busy.filter((b) => b.day === d)), LUNCH[p.lunch.slot], p.lunch.minutes)) return;
      }
      const v = goalVector(p.order, all, hours, lunchMin);
      if (!best || cmp(v, best) < 0) best = v;
      return;
    }
    const { c, opts } = list[i];
    const placed = pick.flat();
    for (const ms of opts) {
      if (ms.some((m) => placed.some((x) => clash(m, x)))) continue;
      pick.push(ms); rec(i + 1, hours + c.hours); pick.pop();
    }
    if (p.modes[c.code] !== 'required') rec(i + 1, hours);
  };
  rec(0, 0);
  return best;
}

// Runs one scenario the way the app does (3 s search, top 10) and measures it.
export function run(input, prefs, timeMs = 3000) {
  const started = performance.now();
  const out = solve(cleanInput({ courses: input.courses, prefs }), { timeMs, topK: 10 });
  return { out, ms: Math.round(performance.now() - started) };
}
