// Makes demo/sample.json, the example data of the /demo page, from a saved course list
// (12 courses, 144 sections, from a real portal export). Only the course table is kept: codes,
// names, sections, times, rooms, teachers and status. No student name or number is in the source,
// and nothing about the student is written.
// Usage: node tools/make-sample.mjs path/to/cleaned_sections.json
import { readFileSync, writeFileSync } from 'node:fs';
import { cleanInput } from '../public/engine/clean.js';

const DAYS = { 'الأحد': 1, 'الاثنين': 2, 'الثلاثاء': 3, 'الأربعاء': 4, 'الخميس': 5 };
const clock = (s) => { const [h, m] = s.split(':').map(Number); return h * 60 + m; };
const raw = JSON.parse(readFileSync(process.argv[2], 'utf8'));

const courses = raw.map((c) => {
  const sections = c.sections.map((s) => {
    const meetings = s.slots.map((x) => ({ day: DAYS[x.day], start: clock(x.start), end: clock(x.end), room: x.room || '' }));
    if (meetings.some((m) => !m.day)) throw new Error('unknown day in ' + c.course_code);
    return {
      number: String(s.section_number), type: s.type.includes('عملي') ? 'practical' : 'theory',
      status: s.status.includes('مفتوح') ? 'open' : 'closed', instructor: s.instructor || '',
      meetings, unknownTime: meetings.length === 0, linkedTo: null,
    };
  });
  // The export has no credit hours: one 50-minute class a week is one hour, so the most common
  // number of weekly classes is used.
  const counts = {};
  for (const s of sections) if (s.meetings.length) counts[s.meetings.length] = (counts[s.meetings.length] || 0) + 1;
  const hours = Number(Object.entries(counts).sort((a, b) => b[1] - a[1])[0][0]);
  return { code: c.course_code, name: c.course_name, hours, sections };
});
const input = cleanInput({ courses });
if (!input) throw new Error('the sample does not pass the import checks');
const all = input.courses.flatMap((c) => c.sections);
const out = {
  courses: input.courses,
  counts: { courses: input.courses.length, sections: all.length, unknownTime: all.filter((s) => s.unknownTime).length, closed: all.filter((s) => s.status === 'closed').length },
  warnings: [],
};
writeFileSync(new URL('../demo/sample.json', import.meta.url), JSON.stringify(out));
console.log(`demo/sample.json: ${out.counts.courses} courses, ${out.counts.sections} sections, ${input.courses.reduce((s, c) => s + c.hours, 0)} hours`);
