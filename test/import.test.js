import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { parseHTML } from 'linkedom';
import { parsePortal, parseMeetings, parseClock, normDigits } from '../public/import/parse.js';
import { extractHtml } from '../public/import/mhtml.js';
import { solve, defaultPrefs } from '../public/engine/solve.js';

const fixture = (name) => readFileSync(new URL('./fixtures/' + name, import.meta.url), 'utf8');
const docOf = (html) => parseHTML(html).document;

test('clock: Arabic AM/PM marks and digits', () => {
  assert.equal(parseClock('01:00 م'), 13 * 60);
  assert.equal(parseClock('12:30 م'), 12 * 60 + 30);
  assert.equal(parseClock('12:10 ص'), 10);
  assert.equal(parseClock('08:00 ص'), 8 * 60);
  assert.equal(parseClock(normDigits('٠٩:٠٠ ص')), 9 * 60);
  assert.equal(parseClock('nonsense'), null);
});

test('meetings: several meetings, several days, rooms, empty = by arrangement', () => {
  const r = parseMeetings('1 3@t01:00 م - 01:50 م@r203@n2@t٠٨:٠٠ ص - ٠٨:٥٠ ص@rLAB1');
  assert.deepEqual(r.meetings, [
    { day: 1, start: 780, end: 830, room: '203' },
    { day: 3, start: 780, end: 830, room: '203' },
    { day: 2, start: 480, end: 530, room: 'LAB1' },
  ]);
  assert.equal(parseMeetings('').unknownTime, true);
  assert.equal(parseMeetings('---').unknownTime, true);
});

test('the empty portal page (only the --- row) imports as empty, not as an error', () => {
  const html = `<form id="myForm"><table id="myForm:offeredCoursesTable"><tbody><tr class="ROW1">
    <td>---</td><td>---</td><td></td><td>---</td><td></td><td><span>---</span></td>
    <td><a><input id="myForm:offeredCoursesTable:0:instructor" type="hidden" value="---"/>
    <input id="myForm:offeredCoursesTable:0:section" type="hidden" value="---"/></a></td></tr></tbody></table></form>`;
  const r = parsePortal(docOf(html));
  assert.equal(r.ok, true);
  assert.equal(r.empty, true);
});

test('a page without the table is refused', () => {
  const r = parsePortal(docOf('<html><body><table id="other"></table></body></html>'));
  assert.equal(r.ok, false);
  assert.equal(r.error, 'tableNotFound');
});

test('fake portal: reads every row, including the hidden pages', () => {
  const r = parsePortal(docOf(fixture('fake-portal.html')));
  assert.equal(r.ok, true);
  assert.equal(r.counts.sections, 60);
  assert.equal(r.counts.courses, 8);
  assert.equal(r.counts.unknownTime, 1);
  const quran = r.courses.find((c) => c.code === 'قرأ 3012');
  assert.equal(quran.hours, 1);
  // Practical rows are linked to the theory row above them.
  const prog = r.courses.find((c) => c.code === 'علم 1101');
  const practicals = prog.sections.filter((s) => s.type === 'practical');
  assert.equal(practicals.length, 6);
  for (const p of practicals) {
    const i = prog.sections.indexOf(p);
    assert.equal(p.linkedTo, prog.sections[i - 1].number);
  }
  assert.deepEqual(r.warnings.filter((w) => w.kind !== 'weekendDay'), []);
});

test('fake portal: personal details are not in the import result', () => {
  const r = parsePortal(docOf(fixture('fake-portal.html')));
  const text = JSON.stringify(r);
  assert.ok(!text.includes('000000000'));
  assert.ok(!text.includes('طالب تجريبي'));
});

test('Android .mhtml file gives the same result as the .html file', () => {
  const a = parsePortal(docOf(fixture('fake-portal.html')));
  const b = parsePortal(docOf(extractHtml(fixture('fake-portal.mhtml'))));
  assert.deepEqual(b, a);
});

test('import feeds the engine end to end', () => {
  const r = parsePortal(docOf(fixture('fake-portal.html')));
  const modes = { 'علم 1101': 'required', 'رياض 1102': 'required', 'قرأ 3012': 'required' };
  const out = solve({ courses: r.courses, prefs: { ...defaultPrefs(), modes, targetHours: 13 } });
  assert.ok(['ok', 'none'].includes(out.status));
  assert.equal(out.complete, true);
});

test('bookmark: the copied table (with live hidden values) reads like the full page', async () => {
  const { grabTable } = await import('../public/import/pagegrab.js');
  const { readPage } = await import('../public/import/read.js');
  const doc = docOf(fixture('fake-portal.html'));
  const full = parsePortal(docOf(fixture('fake-portal.html')));
  const html = grabTable(doc);
  assert.ok(html && !html.includes('<script'));
  const r = readPage(new TextEncoder().encode(html), docOf);
  assert.equal(r.ok, true);
  assert.equal(r.noTimes, false);
  assert.deepEqual(r.imported.counts, full.counts);
  assert.deepEqual(r.imported.courses.map((c) => c.code), full.courses.map((c) => c.code));
  assert.deepEqual(r.imported.courses[0].sections[0].meetings, full.courses[0].sections[0].meetings);
  assert.deepEqual(readPage(new TextEncoder().encode('<html><body>hi</body></html>'), docOf), { ok: false, reason: 'noTable' });
  assert.equal(grabTable(docOf('<html><body><p>home</p></body></html>')), null);
});

// Real portal order seen by a student: a course can start with its practical (عملي)
// row, before the theory (نظري) row. The practical must still be linked, or the
// schedule silently drops the lab.
test('practical listed before its theory is still linked (lab-first order)', () => {
  let i = 0;
  const row = (code, name, num, type, hours, section) => `<tr class="ROW1">
    <td>${code}</td><td>${name}</td><td>${num}</td><td>${type}</td><td>${hours}</td><td><span>مفتوحة</span></td>
    <td><a><input id="myForm:offeredCoursesTable:${i}:instructor" type="hidden" value="---"/>
    <input id="myForm:offeredCoursesTable:${i++}:section" type="hidden" value="${section}"/></a></td></tr>`;
  const html = `<form id="myForm"><table id="myForm:offeredCoursesTable"><tbody>
    ${row('عال 3304', 'المترجمات ونظرية الحوسبة', '6054', 'نظري', '3', ' 1 @t 08:00 ص - 08:50 ص @r CL-1')}
    ${row('عال 3304', 'المترجمات ونظرية الحوسبة', '6051', 'عملي', '', ' 3 @t 08:00 ص - 08:50 ص @r CL-2')}
    ${row('عال 3304', 'المترجمات ونظرية الحوسبة', '6055', 'نظري', '3', ' 2 @t 08:00 ص - 08:50 ص @r CL-1')}
    ${row('عال 3304', 'المترجمات ونظرية الحوسبة', '6053', 'عملي', '', ' 4 @t 08:00 ص - 08:50 ص @r CL-2')}
    ${row('تقا 3410', 'قابلية التوسع في البيانات وتحليلاتها', '5923', 'عملي', '', ' 3 @t 08:00 ص - 08:50 ص @r CL-210 @n  3 @t 09:00 ص - 09:50 ص @r CL-210')}
    ${row('تقا 3410', 'قابلية التوسع في البيانات وتحليلاتها', '5925', 'نظري', '3', ' 2 @t 10:00 ص - 10:50 ص @r CL-205 @n  2 @t 11:00 ص - 11:50 ص @r CL-205')}
    ${row('تقا 3320', 'مادة', '5727', 'عملي', '', ' 4 @t 08:00 ص - 08:50 ص @r CL-106')}
    ${row('تقا 3320', 'مادة', '5731', 'نظري', '3', ' 2 @t 10:00 ص - 10:50 ص @r CL-105')}
    ${row('تقا 3320', 'مادة', '5724', 'عملي', '', ' 5 @t 01:00 م - 01:50 م @r CL-106')}
    ${row('تقا 9999', 'عملي وحده', '1', 'عملي', '', ' 1 @t 01:00 م - 01:50 م @r X')}
    ${row('تقا 9998', 'مادة أخرى', '2', 'نظري', '2', ' 1 @t 03:00 م - 03:50 م @r X')}
  </tbody></table></form>`;
  const r = parsePortal(docOf(html));
  const link = (code, num) => r.courses.find((c) => c.code === code).sections.find((s) => s.number === num).linkedTo;
  // theory-first order keeps working
  assert.equal(link('عال 3304', '6051'), '6054');
  assert.equal(link('عال 3304', '6053'), '6055');
  // lab-first order: the practical belongs to the theory right after it
  assert.equal(link('تقا 3410', '5923'), '5925');
  assert.equal(link('تقا 3320', '5727'), '5731');
  assert.equal(link('تقا 3320', '5724'), '5731');
  // a practical with no theory of its own course anywhere stays unlinked and is reported
  assert.equal(link('تقا 9999', '1'), null);
  assert.deepEqual(r.warnings.filter((w) => w.kind === 'practicalNotLinked').map((w) => w.code), ['تقا 9999']);

  // And the schedule now carries the lab: Tuesday 08:00-09:50 for تقا 3410.
  const out = solve({ courses: r.courses.filter((c) => c.code === 'تقا 3410'), prefs: { ...defaultPrefs(), modes: { 'تقا 3410': 'required' }, targetHours: 3 } });
  const nums = out.results[0].courses[0].choices[0].sections.map((s) => s.number).sort();
  assert.deepEqual(nums, ['5923', '5925']);
});

// Two real portal orders, seen by students (Dec 2026).
function portalTable(rows) {
  let i = 0;
  const row = ([code, num, type, hours, section]) => `<tr class="ROW1">
    <td>${code}</td><td>مادة</td><td>${num}</td><td>${type}</td><td>${hours}</td><td><span>مفتوحة</span></td>
    <td><a><input id="myForm:offeredCoursesTable:${i}:instructor" type="hidden" value="---"/>
    <input id="myForm:offeredCoursesTable:${i++}:section" type="hidden" value="${section}"/></a></td></tr>`;
  return docOf(`<form id="myForm"><table id="myForm:offeredCoursesTable"><tbody>${rows.map(row).join('')}</tbody></table></form>`);
}
const at = (d, hh) => ` ${d} @t ${hh}:00 ص - ${hh}:50 ص @r R`;

test('one theory with four practicals under it: all four linked, link is certain', () => {
  const r = parsePortal(portalTable([
    ['همك 3522', '5857', 'نظري', '3', at(1, '08')],
    ['همك 3522', '5858', 'عملي', '', at(2, '08')],
    ['همك 3522', '5859', 'عملي', '', at(2, '09')],
    ['همك 3522', '5861', 'عملي', '', at(3, '08')],
    ['همك 3522', '5862', 'عملي', '', at(3, '09')],
  ]));
  const c = r.courses[0];
  for (const s of c.sections.filter((x) => x.type === 'practical')) assert.equal(s.linkedTo, '5857');
  assert.equal(c.linkUnsure, undefined);
  assert.ok(!c.sections.some((s) => s.linkUnsure));
  assert.ok(!r.warnings.some((w) => w.kind === 'linkUnsure'));
});

test('mixed order (ن ع ع ن ن ع ع): nearest theory, marked not certain, shown on the result', () => {
  const r = parsePortal(portalTable([
    ['شبك 1', '1', 'نظري', '3', at(1, '08')],
    ['شبك 1', '2', 'عملي', '', at(2, '08')],
    ['شبك 1', '3', 'عملي', '', at(2, '09')],
    ['شبك 1', '4', 'نظري', '3', at(1, '09')],
    ['شبك 1', '5', 'نظري', '3', at(1, '10')],
    ['شبك 1', '6', 'عملي', '', at(3, '08')],
    ['شبك 1', '7', 'عملي', '', at(3, '09')],
  ]));
  const c = r.courses[0];
  const link = (n) => c.sections.find((s) => s.number === n).linkedTo;
  // The student's reading: 1 with 2, 4 with 3, 5 with 6 (and 7, the nearest).
  assert.equal(link('2'), '1');
  assert.equal(link('3'), '4');
  assert.equal(link('6'), '5');
  assert.equal(link('7'), '5');
  assert.equal(c.linkUnsure, true);
  assert.ok(c.sections.every((s) => s.linkUnsure));
  assert.ok(r.warnings.some((w) => w.kind === 'linkUnsure' && w.code === 'شبك 1'));

  const out = solve({ courses: r.courses, prefs: { ...defaultPrefs(), modes: { 'شبك 1': 'required' }, targetHours: 3 } });
  assert.equal(out.status, 'ok');
  for (const res of out.results) {
    assert.equal(res.courses[0].linkUnsure, true);
    // Never a theory alone: every option carries a lab.
    for (const ch of res.courses[0].choices) assert.equal(ch.sections.length, 2);
  }
});

test('a course with no time at all (graduation project) is taken, its hours count, it sits beside the week', () => {
  const r = parsePortal(portalTable([
    ['مشر 4999', '9001', 'نظري', '4', '---'],
    ['علم 1101', '100', 'نظري', '3', at(1, '08')],
    ['علم 1101', '101', 'نظري', '3', '---'],
  ]));
  assert.equal(r.counts.unknownTime, 1); // only the lone timeless section of علم 1101
  const out = solve({ courses: r.courses, prefs: { ...defaultPrefs(), modes: { 'مشر 4999': 'required', 'علم 1101': 'required' }, targetHours: 7 } });
  assert.equal(out.status, 'ok');
  const best = out.results[0];
  assert.equal(best.metrics.hours, 7);
  const grad = best.courses.find((c) => c.code === 'مشر 4999');
  assert.equal(grad.timeless, true);
  assert.deepEqual(grad.meetings, []);
  // The lone timeless section of a timed course is still never used.
  const prog = best.courses.find((c) => c.code === 'علم 1101');
  assert.deepEqual(prog.choices.map((ch) => ch.sections[0].number), ['100']);
  assert.deepEqual(out.unknownTime, [{ code: 'علم 1101', number: '101' }]);
});

test('theory, 3 practicals, theory, 2 practicals: each practical stays with the theory above it, certain', () => {
  const r = parsePortal(portalTable([
    ['شبك 2', '1', 'نظري', '3', at(1, '08')],
    ['شبك 2', '2', 'عملي', '', at(2, '08')],
    ['شبك 2', '3', 'عملي', '', at(2, '09')],
    ['شبك 2', '4', 'عملي', '', at(2, '10')],
    ['شبك 2', '5', 'نظري', '3', at(1, '09')],
    ['شبك 2', '6', 'عملي', '', at(3, '08')],
    ['شبك 2', '7', 'عملي', '', at(3, '09')],
  ]));
  const c = r.courses[0];
  const link = (n) => c.sections.find((s) => s.number === n).linkedTo;
  assert.deepEqual(['2', '3', '4', '6', '7'].map(link), ['1', '1', '1', '5', '5']);
  assert.equal(c.linkUnsure, undefined);
});
