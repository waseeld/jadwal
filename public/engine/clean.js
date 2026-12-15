// Keeps only the fields the engine needs, with strict limits. Runs on the device before every
// search and on every import, so a strange or very large page can never slow the search down.
// meetings: classes a week in one section. Real sections have up to 15 (English: 3 a day, every
// day). A section with more is never cut short (its missing classes could clash): it is kept with no
// time, so it is left out of schedules and reported like any section without a time.
export const LIMITS = { courses: 40, sections: 800, meetings: 40 };

const str = (v, max = 120) => (typeof v === 'string' ? v.slice(0, max) : '');
const int = (v, lo, hi) => (Number.isInteger(v) && v >= lo && v <= hi ? v : null);

export function cleanInput(input) {
  if (!input || !Array.isArray(input.courses) || input.courses.length > LIMITS.courses) return null;
  let total = 0;
  const courses = [];
  for (const c of input.courses) {
    if (!c || !Array.isArray(c.sections)) return null;
    total += c.sections.length;
    if (total > LIMITS.sections) return null;
    const sections = [];
    for (const s of c.sections) {
      const meetings = [];
      const given = Array.isArray(s.meetings) ? s.meetings : [];
      for (const m of given.length > LIMITS.meetings ? [] : given) {
        const day = int(m.day, 1, 5), start = int(m.start, 0, 1439), end = int(m.end, 1, 1440);
        if (day === null || start === null || end === null || end <= start) return null;
        meetings.push({ day, start, end, room: str(m.room, 30) });
      }
      sections.push({
        number: str(s.number, 20), type: s.type === 'practical' ? 'practical' : 'theory',
        status: s.status === 'open' ? 'open' : 'closed', instructor: str(s.instructor, 80),
        meetings, unknownTime: meetings.length === 0, linkedTo: s.linkedTo ? str(s.linkedTo, 20) : null,
        linkUnsure: s.linkUnsure === true,
      });
    }
    courses.push({ code: str(c.code, 40), name: str(c.name, 120), hours: int(c.hours, 0, 12) ?? 0, sections,
      linkUnsure: sections.some((s) => s.linkUnsure) });
  }
  const p = input.prefs || {};
  const modes = {};
  for (const [k, v] of Object.entries(p.modes || {})) if (['required', 'optional', 'avoid'].includes(v)) modes[str(k, 40)] = v;
  const lockedSections = {};
  for (const [k, v] of Object.entries(p.lockedSections || {})) if (Array.isArray(v)) lockedSections[str(k, 40)] = v.slice(0, 20).map((x) => str(x, 20));
  const excludedSections = {};
  for (const [k, v] of Object.entries(p.excludedSections || {})) if (Array.isArray(v)) excludedSections[str(k, 40)] = v.slice(0, 60).map((x) => str(x, 20));
  const lockedTeachers = {};
  for (const [k, v] of Object.entries(p.lockedTeachers || {})) lockedTeachers[str(k, 40)] = str(v, 80);
  const busy = [];
  for (const b of (Array.isArray(p.busy) ? p.busy : []).slice(0, 40)) {
    const day = int(b.day, 1, 5), start = int(b.start, 0, 1439), end = int(b.end, 1, 1440);
    if (day !== null && start !== null && end !== null && end > start) busy.push({ day, start, end });
  }
  const lunch = p.lunch || {};
  return {
    courses,
    prefs: {
      modes,
      targetHours: int(p.targetHours, 1, 30) ?? 16,
      // The hours range (both ends 1..30); without it, exactly targetHours.
      minHours: int(p.minHours, 1, 30), maxHours: int(p.maxHours, 1, 30),
      includeClosed: p.includeClosed === true,
      unlink: p.unlink === true,
      lockedSections,
      lockedTeachers,
      excludedSections,
      blockedTeachers: (Array.isArray(p.blockedTeachers) ? p.blockedTeachers : []).slice(0, 40).map((x) => str(x, 80)),
      busy,
      lunch: { on: lunch.on === true, slot: lunch.slot === 'after' ? 'after' : 'before', minutes: [30, 40, 60].includes(lunch.minutes) ? lunch.minutes : 30 },
      order: (Array.isArray(p.order) ? p.order : []).filter((k) => ['hours', 'daysOff', 'gaps', 'finishEarly', 'startLate'].includes(k)).slice(0, 5),
    },
  };
}
