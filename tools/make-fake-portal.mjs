// Builds a FAKE portal page with the same table structure as the real one,
// filled with made-up courses. Used to test the import before Dec 13.
import { writeFileSync } from 'node:fs';

const ar = (s) => String(s).replace(/\d/g, (d) => '٠١٢٣٤٥٦٧٨٩'[d]);
const clock = (min, arabic) => {
  let h = Math.floor(min / 60); const m = min % 60; const pm = h >= 12;
  if (h > 12) h -= 12; if (h === 0) h = 12;
  const s = `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')} ${pm ? 'م' : 'ص'}`;
  return arabic ? ar(s) : s;
};
const meeting = (days, start, mins, room, arabic) =>
  `${days}@t${clock(start, arabic)} - ${clock(start + mins, arabic)}@r${room}`;

let seed = 7;
const rnd = (n) => { seed = (seed * 1103515245 + 12345) % 2147483648; return seed % n; };
const teachers = ['أحمد سالم', 'خالد عمر', 'يوسف علي', 'محمد حسن', 'عبدالله سعيد', 'إبراهيم نور'];

const courses = [
  { code: 'علم 1101', name: 'مقدمة في البرمجة', hours: 3, n: 6, practical: true },
  { code: 'علم 1203', name: 'هياكل البيانات', hours: 3, n: 5, practical: true },
  { code: 'رياض 1102', name: 'التفاضل والتكامل', hours: 3, n: 6 },
  { code: 'قرأ 3012', name: 'القرآن الكريم (4)', hours: 1, n: 8 },
  { code: 'عرب 1201', name: 'مهارات الكتابة', hours: 2, n: 5 },
  { code: 'سلم 1301', name: 'الثقافة الإسلامية', hours: 2, n: 6 },
  { code: 'احص 2101', name: 'مبادئ الإحصاء', hours: 3, n: 5 },
  { code: 'علم 2210', name: 'قواعد البيانات', hours: 3, n: 4, practical: true },
];

const rows = [];
let num = 1300;
for (const c of courses) {
  for (let i = 0; i < c.n; i++) {
    const number = String(num++);
    const arabic = rnd(4) === 0;
    const start = 8 * 60 + 60 * rnd(9);
    let section;
    if (c.code === 'سلم 1301' && i === 0) section = ''; // by arrangement
    else if (rnd(3) === 0) section = meeting(rnd(2) ? '1 3' : '2 4', start, 50, 100 + rnd(300), arabic);
    else section = [meeting(1 + rnd(5), start, 50, 100 + rnd(300), arabic), meeting(1 + rnd(5), 8 * 60 + 60 * rnd(9), 50, 100 + rnd(300), arabic)].join('@n');
    rows.push({ c, number, type: 'نظري', hours: String(c.hours), status: rnd(5) === 0 ? 'مغلقة' : 'مفتوحة', teacher: teachers[rnd(6)], section });
    if (c.practical) {
      const pStart = 8 * 60 + 60 * rnd(8);
      rows.push({ c, number: String(num++), type: 'عملي', hours: '', status: rnd(6) === 0 ? 'مغلقة' : 'مفتوحة', teacher: teachers[rnd(6)], section: meeting(1 + rnd(5), pStart, 110, 'LAB' + rnd(9), false) });
    }
  }
}

const esc = (s) => s.replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;');
const tr = rows.map((r, i) => `<tr class="ROW${(i % 2) + 1}">
<td data-th="">${esc(r.c.code)}</td>
<td data-th="">${esc(r.c.name)}</td>
<td data-th="">${r.number}</td>
<td data-th="">${r.type}</td>
<td data-th="">${r.hours}</td>
<td data-th=""><span style="color:">${r.status}</span></td>
<td data-th=""><a href="#" onclick="javascript:showToolTip(event,'${i}');return false;">التفاصيل<input id="myForm:offeredCoursesTable:${i}:instructor" name="myForm:offeredCoursesTable:${i}:instructor" type="hidden" value="${esc(r.teacher)}"/><input id="myForm:offeredCoursesTable:${i}:section" name="myForm:offeredCoursesTable:${i}:section" type="hidden" value="${esc(r.section)}"/><input id="myForm:offeredCoursesTable:${i}:examPeriod" name="myForm:offeredCoursesTable:${i}:examPeriod" type="hidden" value=""/></a></td>
</tr>`).join('\n');

const html = `<!DOCTYPE html>
<html dir="rtl" lang="ar"><head><meta charset="utf-8"><title>FAKE portal page (test only)</title></head>
<body>
<p>طالب تجريبي — رقم الطالب 000000000 — رقم الجوال 0000000000</p>
<form id="myForm" name="myForm" method="post" action="/iu/ui/student/offeredCourses/index/offeredCoursesIndex.faces">
<table border="1" id="myForm:offeredCoursesTable" width="100%">
<thead><tr><th></th><th></th><th></th><th></th><th></th><th></th><th></th></tr></thead>
<tbody>
${tr}
</tbody></table></form>
<script>
// Same idea as the portal: show 15 rows, hide the rest.
document.querySelectorAll('#myForm\\\\:offeredCoursesTable tbody tr').forEach((r, i) => { if (i >= 15) r.style.display = 'none'; });
</script>
</body></html>`;

const out = process.argv[2] || 'test/fixtures/fake-portal.html';
writeFileSync(out, html);

// Also an .mhtml copy, like Android Chrome "download page".
function toQP(text) {
  const out = [];
  for (const line of text.split('\n')) {
    let cur = '';
    for (const byte of Buffer.from(line, 'utf8')) {
      const tok = byte >= 33 && byte <= 126 && byte !== 61 ? String.fromCharCode(byte) : byte === 32 ? ' ' : '=' + byte.toString(16).toUpperCase().padStart(2, '0');
      if (cur.length + tok.length > 75) { out.push(cur + '='); cur = ''; }
      cur += tok;
    }
    out.push(cur);
  }
  return out.join('\r\n');
}
const qp = toQP(html);
const mhtml = `From: <Saved by Blink>
Snapshot-Content-Location: https://eduportal.iu.edu.sa/iu/ui/student/offeredCourses/index/offeredCoursesIndex.faces
Subject: =?utf-8?Q?test?=
MIME-Version: 1.0
Content-Type: multipart/related;
\ttype="text/html";
\tboundary="----MultipartBoundary--TEST----"

------MultipartBoundary--TEST----
Content-Type: text/html
Content-ID: <frame-TEST@mhtml.blink>
Content-Transfer-Encoding: quoted-printable
Content-Location: https://eduportal.iu.edu.sa/iu/ui/student/offeredCourses/index/offeredCoursesIndex.faces

${qp}
------MultipartBoundary--TEST------
`;
writeFileSync(out.replace(/\.html$/, '.mhtml'), mhtml);
console.log('rows', rows.length);
