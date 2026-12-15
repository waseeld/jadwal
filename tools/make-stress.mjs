// Builds a MADE-UP portal page at the import limits (40 courses, 800 sections), with every messy
// case the real portal can show, then reads it with the real import code.
// Writes:
//   test/fixtures/stress-portal.html       the page (upload it on the import page to test the import)
//   test/fixtures/stress-over-limit.html   the same page with one course too many (41)
//   demo/sample.json                       only with --demo: what the import gives, so /demo opens with it
//                                          (for a preview branch; main keeps the real student's sample)
// Course codes and names are real (from demo/data); days, times, rooms, teachers and section
// numbers are made up. Usage: node tools/make-stress.mjs [--demo]
import { readFileSync, writeFileSync, readdirSync } from 'node:fs';
import { parseHTML } from 'linkedom';
import { parsePortal } from '../public/import/parse.js';
import { cleanInput, LIMITS } from '../public/engine/clean.js';

const ROOT = new URL('../', import.meta.url);

let seed = 1448;
const rnd = (n) => { seed = (seed * 1103515245 + 12345) % 2147483648; return Math.floor((seed / 2147483648) * n); };
const pick = (a) => a[rnd(a.length)];

// Real course codes and names to make the page look real.
const real = new Map();
for (const f of readdirSync(new URL('demo/data/', ROOT))) {
  if (f === 'index.json') continue;
  for (const c of JSON.parse(readFileSync(new URL('demo/data/' + f, ROOT), 'utf8')).courses) real.set(c.code, c.name);
}
const pool = [...real.entries()].filter(([code]) => !/^(إنجل|قرأ 33|مشر)/.test(code));

const ar = (s) => String(s).replace(/\d/g, (d) => '٠١٢٣٤٥٦٧٨٩'[d]);
const clock = (min, arabic) => {
  let h = Math.floor(min / 60); const m = min % 60; const pm = h >= 12;
  if (h > 12) h -= 12; if (h === 0) h = 12;
  const s = `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')} ${pm ? 'م' : 'ص'}`;
  return arabic ? ar(s) : s;
};
// One portal meeting text: "1 3@t01:00 م - 01:50 م@r203"
const meet = (days, start, mins, room, arabic) => `${days}@t${clock(start, arabic)} - ${clock(start + mins, arabic)}@r${room}`;
const HOURS = [8, 9, 10, 11, 12, 13, 14, 15, 16, 17, 18, 19, 20];
const teachers = ['أحمد سالم الحربي', 'خالد عمر الجهني', 'يوسف علي المطيري', 'محمد حسن الشنقيطي', 'عبدالله سعيد الغامدي',
  'إبراهيم نور الدين', 'سليمان فهد العتيبي', 'عمر عبدالرحمن البخاري', 'حمزة ياسين الأنصاري', 'بلال محمود السوداني',
  'مصطفى كمال المصري', 'طارق زياد الأندونيسي'];

// A theory section with `n` weekly classes of 50 minutes (some 80), on different days.
function theoryTimes(n, arabic) {
  if (n >= 10) {
    // Language courses: 3 classes a day, every day (15 meetings).
    const h = 8 + rnd(9);
    return [1, 2, 3, 4, 5].map((d) => [0, 1, 2].map((k) => meet(d, (h + k) * 60, 50, 'L' + rnd(20), arabic)).join('@n')).join('@n');
  }
  if (n >= 6) {
    // Quran readings: two days, n/2 classes on each.
    const days = [1, 2, 3, 4, 5].sort(() => rnd(3) - 1).slice(0, 2);
    const h = 8 + rnd(8);
    return days.map((d) => Array.from({ length: Math.ceil(n / 2) }, (_, k) => meet(d, (h + k) * 60, 50, String(100 + rnd(300)), arabic)).join('@n')).join('@n');
  }
  if (n === 2 && rnd(3) === 0) return meet(pick(['1 3', '2 4', '3 5']), pick(HOURS) * 60, 50, String(100 + rnd(300)), arabic); // "1 3@t…"
  if (n === 2 && rnd(5) === 0) return meet(1 + rnd(5), pick([8, 9.5, 11, 12.5, 14]) * 60, 80, String(100 + rnd(300)), arabic); // one 80-minute class
  const days = [1, 2, 3, 4, 5].sort(() => rnd(3) - 1).slice(0, n);
  return days.map((d) => meet(d, pick(HOURS) * 60, 50, String(100 + rnd(300)), arabic)).join('@n');
}
const labTime = (arabic) => meet(1 + rnd(5), pick([8, 10, 13, 15, 17]) * 60, 110, 'LAB' + rnd(9), arabic);

// The 40 courses. kind: theory | theoryFirst | labFirst | mixed | oneTheory | timeless | english | quran
const plan = [
  { kind: 'english', hours: 3, n: 12 },
  { kind: 'quran', hours: 6, n: 8 },
  { kind: 'quran', hours: 4, n: 10 },
  { kind: 'timeless', hours: 4, n: 2, code: 'مشر 4999', name: 'مشروع التخرج' },
  { kind: 'timeless', hours: 2, n: 3, code: 'مشر 4998', name: 'التدريب الميداني' },
  { kind: 'theoryFirst', hours: 4, n: 8 }, { kind: 'theoryFirst', hours: 3, n: 7 }, { kind: 'theoryFirst', hours: 4, n: 6 },
  { kind: 'theoryFirst', hours: 3, n: 6 }, { kind: 'theoryFirst', hours: 3, n: 5 },
  { kind: 'labFirst', hours: 4, n: 6 }, { kind: 'labFirst', hours: 3, n: 5 }, { kind: 'labFirst', hours: 3, n: 4 },
  { kind: 'mixed', hours: 3, n: 6 }, { kind: 'mixed', hours: 4, n: 5 }, { kind: 'mixed', hours: 3, n: 4 },
  { kind: 'oneTheory', hours: 3, n: 1 },
  // Plain courses, many sections each, like ترخ 3008 (33) and ثقف 3001 (28).
  ...[33, 33, 32, 30, 30, 30, 28, 28, 28, 26, 26, 26, 24, 24, 24, 22, 22, 22, 20, 20, 20, 18, 18].map((n, i) => ({ kind: 'theory', hours: [2, 2, 2, 3, 1, 2, 3, 2, 2, 3][i % 10], n })),
];

function build(extraCourse) {
  seed = 1448;
  const rows = [];
  let num = 700;
  const used = new Set();
  const courses = plan.concat(extraCourse ? [{ kind: 'theory', hours: 2, n: 1 }] : []);
  for (const c of courses) {
    if (!c.code) {
      let p; do p = pick(pool); while (used.has(p[0]));
      c.code = c.kind === 'english' ? 'إنجل 3112' : c.kind === 'quran' ? `قرأ ${3300 + c.n}` : p[0];
      c.name = c.kind === 'english' ? 'لغة انجليزية (2)' : c.kind === 'quran' ? `القراءات السبع ${c.n}` : p[1];
    }
    used.add(c.code);
    const row = (type, text, extra = {}) => {
      const arabic = rnd(4) === 0;
      rows.push({
        code: c.code, name: c.name, number: String(num++), type, hours: type === 'نظري' ? String(c.hours) : '',
        status: rnd(5) === 0 ? 'مغلقة' : 'مفتوحة',
        teacher: rnd(15) === 0 ? '---' : pick(teachers),
        section: text === undefined ? '' : text, arabic, ...extra,
      });
      return rows[rows.length - 1];
    };
    const perWeek = c.kind === 'english' ? 15 : c.kind === 'quran' ? c.n : Math.max(1, Math.min(4, c.hours));
    const th = () => row('نظري', theoryTimes(perWeek - (['theoryFirst', 'labFirst', 'mixed', 'oneTheory'].includes(c.kind) ? 1 : 0) || 1));
    const labs = (k) => { for (let j = 0; j < k; j++) row('عملي', labTime(rnd(3) === 0)); };
    if (c.kind === 'timeless') { for (let i = 0; i < c.n; i++) row('نظري', ''); continue; }
    if (c.kind === 'theoryFirst') { for (let i = 0; i < c.n; i++) { th(); labs(1 + rnd(3)); } continue; }
    if (c.kind === 'labFirst') { for (let i = 0; i < c.n; i++) { labs(1 + rnd(3)); th(); } continue; }
    if (c.kind === 'oneTheory') { th(); labs(9); continue; }
    if (c.kind === 'mixed') {
      // ن ع ع ن ن ع ع … : neither every lab after its theory nor every lab before it.
      th(); labs(2); for (let i = 1; i < c.n; i++) { th(); if (i % 2 === 0) labs(2); } labs(1);
      continue;
    }
    for (let i = 0; i < c.n; i++) th();
  }
  // Messy rows the real portal can show:
  const plainCodes = new Set(courses.filter((c) => c.kind === 'theory').map((c) => c.code));
  const plain = rows.filter((r) => plainCodes.has(r.code));
  plain[3].section = '---';                       // one section "by arrangement" in a timed course
  plain[10].section = '';                         // one with an empty time field
  plain[20].status = 'غير معروف';                 // unclear status: read as closed
  plain[30].section = meet(1, 19 * 60, 110, '5', false); // evening class
  rows.splice(rows.indexOf(plain[40]) + 1, 0, { ...plain[40] }); // the same row twice
  return { rows, courses };
}

const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;');
function page(rows) {
  const tr = rows.map((r, i) => `<tr class="ROW${(i % 2) + 1}">
<td data-th="">${esc(r.code)}</td>
<td data-th="">${esc(r.name)}</td>
<td data-th="">${r.arabic ? ar(r.number) : r.number}</td>
<td data-th="">${r.type}</td>
<td data-th="">${r.hours}</td>
<td data-th=""><span style="color:">${r.status}</span></td>
<td data-th=""><a href="#" onclick="javascript:showToolTip(event,'${i}');return false;">التفاصيل<input id="myForm:offeredCoursesTable:${i}:instructor" name="myForm:offeredCoursesTable:${i}:instructor" type="hidden" value="${esc(r.teacher)}"/><input id="myForm:offeredCoursesTable:${i}:section" name="myForm:offeredCoursesTable:${i}:section" type="hidden" value="${esc(r.section)}"/><input id="myForm:offeredCoursesTable:${i}:examPeriod" name="myForm:offeredCoursesTable:${i}:examPeriod" type="hidden" value=""/></a></td>
</tr>`).join('\n');
  return `<!DOCTYPE html>
<html lang="ar" dir="rtl"><head><meta charset="utf-8"><title>المقررات المطروحة (صفحة مصطنعة للاختبار)</title></head>
<body><form id="myForm"><p>صفحة مصطنعة لاختبار جدول بأقصى عدد مقررات وشعب. ليست من الجامعة.</p>
<table id="myForm:offeredCoursesTable"><thead><tr><th>رمز المقرر</th><th>اسم المقرر</th><th>الشعبة</th><th>النشاط</th><th>الساعات</th><th>الحالة</th><th>التفاصيل</th></tr></thead>
<tbody>
${tr}
</tbody></table></form></body></html>
`;
}

// The page at the limits.
const { rows } = build(false);
const html = page(rows);
writeFileSync(new URL('test/fixtures/stress-portal.html', ROOT), html);
const parsed = parsePortal(parseHTML(html).document);
const input = cleanInput({ courses: parsed.courses });
if (!input) throw new Error(`the page does not pass the import checks (${parsed.counts.courses} courses, ${parsed.counts.sections} sections)`);
if (input.courses.length !== LIMITS.courses) throw new Error(`expected ${LIMITS.courses} courses, got ${input.courses.length}`);
const sections = input.courses.reduce((n, c) => n + c.sections.length, 0);
if (process.argv.includes('--demo')) writeFileSync(new URL('demo/sample.json', ROOT), JSON.stringify({ courses: input.courses, counts: parsed.counts, warnings: parsed.warnings.slice(0, 50) }));

// One course over the limit.
writeFileSync(new URL('test/fixtures/stress-over-limit.html', ROOT), page(build(true).rows));

const kinds = {};
for (const w of parsed.warnings) kinds[w.kind] = (kinds[w.kind] || 0) + 1;
console.log(`stress-portal.html: ${rows.length} rows -> ${input.courses.length} courses, ${sections} sections (limit ${LIMITS.sections}), ` +
  `${input.courses.reduce((s, c) => s + c.hours, 0)} hours, warnings ${JSON.stringify(kinds)}`);
