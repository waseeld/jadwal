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
