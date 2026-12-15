// Reads the offered-courses table from the university portal page.
// Works on any DOM Document (browser page, uploaded file, or a test DOM).
// Never guesses: anything unclear is reported, not invented.

export const TABLE_ID = 'myForm:offeredCoursesTable';

const DIGITS = { '٠': 0, '١': 1, '٢': 2, '٣': 3, '٤': 4, '٥': 5, '٦': 6, '٧': 7, '٨': 8, '٩': 9,
  '۰': 0, '۱': 1, '۲': 2, '۳': 3, '۴': 4, '۵': 5, '۶': 6, '۷': 7, '۸': 8, '۹': 9 };

export function normDigits(s) {
  return String(s ?? '').replace(/[٠-٩۰-۹]/g, (d) => DIGITS[d]);
}

const clean = (s) => normDigits(s).replace(/ /g, ' ').replace(/\s+/g, ' ').trim();

// "01:00 م" -> minutes. ص/AM = morning, م/PM = afternoon.
export function parseClock(s) {
  const m = clean(s).match(/^(\d{1,2}):(\d{2})\s*(ص|م|AM|PM|am|pm)?$/);
  if (!m) return null;
  let h = Number(m[1]);
  const min = Number(m[2]);
  const mark = (m[3] || '').toLowerCase();
  if (h > 23 || min > 59) return null;
  if (mark === 'م' || mark === 'pm') { if (h < 12) h += 12; }
  else if (mark === 'ص' || mark === 'am') { if (h === 12) h = 0; }
  return h * 60 + min;
}

// "1 3@t01:00 م - 01:50 م@r203@n2@t..." -> [{day,start,end,room}]
export function parseMeetings(raw) {
  const text = clean(raw);
  if (!text || text === '---') return { meetings: [], unknownTime: true, problems: [] };
  const meetings = [];
  const problems = [];
  for (const part of text.split('@n')) {
    if (!part.trim()) continue;
    const [dayTime, room = ''] = part.split('@r');
    const [daysText = '', timeText = ''] = dayTime.split('@t');
    const days = daysText.split(/[\s,،]+/).filter(Boolean).map(Number);
    const [a, b] = timeText.split(/\s*-\s*/);
    const start = a ? parseClock(a) : null;
    const end = b ? parseClock(b) : null;
    if (!days.length || days.some((d) => !Number.isInteger(d)) || start === null || end === null || end <= start) {
      problems.push(part.trim());
      continue;
    }
    for (const day of days) meetings.push({ day, start, end, room: room.trim() });
  }
  return { meetings, unknownTime: meetings.length === 0, problems };
}

function hiddenValue(row, suffix) {
  const el = [...row.querySelectorAll('input')].find((i) => (i.id || i.getAttribute('name') || '').endsWith(':' + suffix));
  return el ? el.getAttribute('value') ?? el.value ?? '' : null;
}

// Links each practical (عملي) row to its theory (نظري) row. The portal gives no link, only the row
// order, and that order is not always the same:
//   theory-first  ن ع ع ن ع ع   every theory row is followed by its practicals (the usual case)
//   lab-first     ع ع ن ع ع ن   every theory row comes after its practicals
//   mixed         ن ع ع ن ن ع ع  neither: some theories come before their labs, some after
// The first two (and a course with one theory row) are read with certainty. A mixed course is
// linked by distance: each practical goes to the nearest theory row of its course (the one above
// when both are as near). That is the best guess, not a fact: the course and its sections are
// marked linkUnsure, so the student is told and can pin the right sections.
export function linkPracticals(sections, warnings) {
  const byCode = new Map();
  sections.forEach((s, i) => { if (!byCode.has(s.code)) byCode.set(s.code, []); byCode.get(s.code).push({ s, i }); });
  for (const [code, rows] of byCode) {
    const list = rows.filter((r) => !r.s.noLink);
    const theories = list.filter((r) => r.s.type !== 'practical');
    const labs = list.filter((r) => r.s.type === 'practical');
    if (!labs.length) continue;
    if (!theories.length) { for (const r of labs) warnings.push({ kind: 'practicalNotLinked', code, number: r.s.number }); continue; }
    const kinds = list.map((r) => (r.s.type === 'practical' ? 'P' : 'T')).join('');
    let mode;
    if (theories.length === 1) mode = 'one';
    else if (/^(TP+)+$/.test(kinds)) mode = 'theoryFirst';
    else if (/^(P+T)+$/.test(kinds)) mode = 'labFirst';
    else mode = 'nearest';
    for (const r of labs) {
      let t;
      if (mode === 'one') t = theories[0];
      else if (mode === 'theoryFirst') t = theories.filter((x) => x.i < r.i).pop();
      else if (mode === 'labFirst') t = theories.find((x) => x.i > r.i);
      else t = theories.reduce((best, x) => (!best || Math.abs(x.i - r.i) < Math.abs(best.i - r.i) ? x : best), null);
      r.s.linkedTo = t.s.number;
    }
    if (mode === 'nearest') {
      for (const r of list) r.s.linkUnsure = true;
      warnings.push({ kind: 'linkUnsure', code });
    }
  }
  for (const s of sections) delete s.noLink;
}

// Returns { ok, courses, warnings, counts, error? }
export function parsePortal(doc) {
  const table = doc.getElementById(TABLE_ID);
  if (!table) return { ok: false, error: 'tableNotFound', courses: [], warnings: [] };
  const body = table.querySelector('tbody') || table;
  const rows = [...body.children].filter((r) => r.tagName === 'TR');
  const warnings = [];
  const sections = [];

  for (const row of rows) {
    const cells = [...row.children].filter((c) => c.tagName === 'TD');
    if (cells.length < 7) continue;
    const [code, name, number, type, hours, status] = cells.slice(0, 6).map((c) => clean(c.textContent));
    if (!code || code === '---') continue; // the portal's empty placeholder row

    const sectionRaw = hiddenValue(row, 'section');
    const instructor = clean(hiddenValue(row, 'instructor') || '');
    if (sectionRaw === null) warnings.push({ kind: 'noTimeField', code, number });
    const parsed = parseMeetings(sectionRaw || '');
    for (const p of parsed.problems) warnings.push({ kind: 'badTime', code, number, text: p });
    for (const m of parsed.meetings) if (m.day < 1 || m.day > 5) warnings.push({ kind: 'weekendDay', code, number, day: m.day });

    let kind = 'theory';
    if (type.includes('عملي')) kind = 'practical';
    else if (!type.includes('نظري')) warnings.push({ kind: 'unknownType', code, number, text: type });

    let st = null;
    if (status.includes('مفتوح')) st = 'open';
    else if (status.includes('مغلق')) st = 'closed';
    else warnings.push({ kind: 'unknownStatus', code, number, text: status });

    const h = /^\d{1,2}$/.test(hours) ? Number(hours) : null;
    const sec = {
      code, name, number, type: kind,
      status: st || 'closed', // unclear status is never treated as open
      instructor: instructor && instructor !== '---' ? instructor : '',
      meetings: parsed.meetings.filter((m) => m.day >= 1 && m.day <= 5),
      unknownTime: parsed.unknownTime,
      hours: h,
      linkedTo: null,
    };
    if (kind === 'practical' && h !== null) { warnings.push({ kind: 'practicalNotLinked', code, number }); sec.noLink = true; }
    sections.push(sec);
  }
  linkPracticals(sections, warnings);

  const byCode = new Map();
  for (const s of sections) {
    if (!byCode.has(s.code)) byCode.set(s.code, { code: s.code, name: s.name, hours: null, sections: [] });
    const c = byCode.get(s.code);
    if (c.hours === null && s.hours !== null && s.type === 'theory') c.hours = s.hours;
    if (c.sections.some((x) => x.number === s.number && x.type === s.type)) {
      warnings.push({ kind: 'duplicateSection', code: s.code, number: s.number });
      continue;
    }
    const { code: _c, name: _n, hours: _h, ...rest } = s;
    c.sections.push(rest);
  }
  const courses = [...byCode.values()];
  for (const c of courses) {
    if (c.sections.some((s) => s.linkUnsure)) c.linkUnsure = true;
    if (c.hours === null) {
      const any = sections.find((s) => s.code === c.code && s.hours !== null);
      c.hours = any ? any.hours : null;
      if (c.hours === null) warnings.push({ kind: 'noHours', code: c.code });
    }
  }
  return {
    ok: true,
    empty: courses.length === 0,
    courses,
    warnings,
    counts: {
      courses: courses.length,
      // A row the portal shows twice is counted once (it was dropped above).
      sections: courses.reduce((n, c) => n + c.sections.length, 0),
      // Sections with no time in a course that has timed ones (left out of schedules). A course
      // with no time at all (e.g. the graduation project) is taken as is, so it is not counted.
      unknownTime: courses.filter((c) => !c.sections.every((s) => s.unknownTime)).reduce((n, c) => n + c.sections.filter((s) => s.unknownTime).length, 0),
      closed: courses.reduce((n, c) => n + c.sections.filter((s) => s.status === 'closed').length, 0),
    },
  };
}
