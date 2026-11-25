// Test helpers: made-up courses and an independent checker + brute-force oracle.
import { WEEK_DAYS, LUNCH_WINDOWS, overlaps, hasFreeRun } from '../public/engine/time.js';

export const t = (s) => { const [h, m] = s.split(':').map(Number); return h * 60 + m; };
export const mt = (day, from, to) => ({ day, start: t(from), end: t(to), room: '' });

export function sec(number, meetings, extra = {}) {
  return { number: String(number), type: 'theory', status: 'open', instructor: 'T' + number, meetings, ...extra };
}

export function course(code, hours, sections) {
  return { code, name: code, hours, sections };
}

// Seeded random for repeatable generated cases.
export function rng(seed) {
  let x = seed >>> 0;
  return () => { x = (x * 1664525 + 1013904223) >>> 0; return x / 2 ** 32; };
}

export function randomCase(seed, nCourses = 5, perCourse = 4) {
  const r = rng(seed);
  const courses = [];
  for (let c = 0; c < nCourses; c++) {
    const sections = [];
    for (let s = 0; s < perCourse; s++) {
      const meetings = [];
      const k = 1 + Math.floor(r() * 2);
      for (let j = 0; j < k; j++) {
        const day = 1 + Math.floor(r() * 5);
        const start = 8 * 60 + 60 * Math.floor(r() * 8);
        meetings.push({ day, start, end: start + 50, room: '' });
      }
      sections.push(sec(`${c}${s}`, meetings, { status: r() < 0.15 ? 'closed' : 'open' }));
    }
    courses.push(course('C' + c, 2 + Math.floor(r() * 2), sections));
  }
  return courses;
}

// Independent checker: every rule, recomputed from scratch.
export function check(result, input) {
  const p = input.prefs;
  const all = [];
  let hours = 0;
  const codes = new Set();
  for (const c of result.courses) {
    const choice = c.choices[0];
    for (const s of choice.sections) {
      const src = input.courses.find((x) => x.code === c.code).sections.find((x) => x.number === s.number);
      if (!src) return 'unknown section';
      if (src.status === 'closed' && !p.includeClosed) return 'closed used';
      all.push(...src.meetings);
    }
    hours += c.hours;
    codes.add(c.code);
  }
  for (let i = 0; i < all.length; i++) for (let j = i + 1; j < all.length; j++) if (overlaps(all[i], all[j])) return 'clash';
  for (const m of all) for (const b of p.busy || []) if (overlaps(m, b)) return 'busy';
  if (hours !== p.targetHours) return 'hours';
  for (const [code, mode] of Object.entries(p.modes || {})) {
    if (mode === 'required' && !codes.has(code)) return 'missing required';
    if (mode === 'avoid' && codes.has(code)) return 'avoid used';
  }
  if (p.lunch && p.lunch.on) {
    for (const d of WEEK_DAYS) {
      const day = all.filter((m) => m.day === d);
      if (!day.length) continue;
      const occ = day.concat((p.busy || []).filter((b) => b.day === d));
      if (!hasFreeRun(occ, LUNCH_WINDOWS[p.lunch.slot], p.lunch.minutes)) return 'lunch';
    }
  }
  return null;
}

// Brute force: best number of attendance days over every combination.
export function bruteBestDays(input) {
  const p = input.prefs;
  const cs = input.courses.filter((c) => (p.modes[c.code] || 'optional') !== 'avoid');
  let best = Infinity;
  const pick = [];
  const rec = (i, hours) => {
    if (i === cs.length) {
      if (hours !== p.targetHours) return;
      const all = pick.flat();
      for (let a = 0; a < all.length; a++) for (let b = a + 1; b < all.length; b++) if (overlaps(all[a], all[b])) return;
      best = Math.min(best, new Set(all.map((m) => m.day)).size);
      return;
    }
    const c = cs[i];
    for (const s of c.sections) {
      if (s.status === 'closed' && !p.includeClosed) continue;
      pick.push(s.meetings); rec(i + 1, hours + c.hours); pick.pop();
    }
    if (p.modes[c.code] !== 'required') rec(i + 1, hours);
  };
  rec(0, 0);
  return best;
}
