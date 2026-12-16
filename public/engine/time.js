// Days: 1 = Sunday ... 5 = Thursday. Times are minutes from midnight.
export const WEEK_DAYS = [1, 2, 3, 4, 5];

export const LUNCH_WINDOWS = {
  before: { start: 10 * 60, end: 12 * 60 },
  after: { start: 12 * 60, end: 13 * 60 + 45 },
};

export function overlaps(a, b) {
  return a.day === b.day && a.start < b.end && b.start < a.end;
}

export function anyOverlap(list, others) {
  for (const a of list) for (const b of others) if (overlaps(a, b)) return true;
  return false;
}

// Is there a free run of `minutes` inside [win.start, win.end] given busy intervals?
export function hasFreeRun(busy, win, minutes) {
  const inside = busy
    .filter((b) => b.start < win.end && b.end > win.start)
    .sort((a, b) => a.start - b.start);
  let cursor = win.start;
  for (const b of inside) {
    if (b.start - cursor >= minutes) return true;
    cursor = Math.max(cursor, b.end);
  }
  return win.end - cursor >= minutes;
}

export function fmt(min) {
  const h = Math.floor(min / 60), m = min % 60;
  return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`;
}

// Valid weekdays (1..5, unique, sorted ascending).
export function cleanDays(list) {
  const seen = new Set();
  for (const d of (Array.isArray(list) ? list : []).slice(0, 20)) {
    if (Number.isInteger(d) && d >= 1 && d <= 5) seen.add(d);
  }
  return [...seen].sort((a, b) => a - b);
}

// Valid weekdays (1..5, sorted, unique) covered by one busy entry ({ day } or { days }).
export function busyDays(b) {
  if (!b || typeof b !== 'object') return [];
  const raw = Array.isArray(b.days) ? b.days : [b.day];
  const seen = new Set();
  for (const d of raw) if (Number.isInteger(d) && d >= 1 && d <= 5) seen.add(d);
  return [...seen].sort((a, x) => a - x);
}

// Turns saved busy entries ({ day } or { days }) into sorted, merged per-day { day, start, end } blocks.
export function expandBusy(list) {
  const byDay = new Map();
  for (const b of (Array.isArray(list) ? list : []).slice(0, 40)) {
    if (!b || typeof b !== 'object') continue;
    const start = Number.isInteger(b.start) && b.start >= 0 && b.start <= 1439 ? b.start : null;
    const end = Number.isInteger(b.end) && b.end >= 1 && b.end <= 1440 ? b.end : null;
    if (start === null || end === null || end <= start) continue;
    for (const day of busyDays(b)) {
      if (!byDay.has(day)) byDay.set(day, []);
      byDay.get(day).push({ day, start, end });
    }
  }
  const out = [];
  for (const day of WEEK_DAYS) {
    const items = (byDay.get(day) || []).sort((a, b) => a.start - b.start || a.end - b.end);
    for (const it of items) {
      const last = out.at(-1);
      if (last && last.day === day && it.start <= last.end) last.end = Math.max(last.end, it.end);
      else out.push({ day, start: it.start, end: it.end });
    }
  }
  return out;
}
