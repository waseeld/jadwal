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
