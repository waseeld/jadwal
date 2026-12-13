// Used by the import bookmark on the portal page. Saving the page as a file loses the hidden
// fields that hold each section's times and instructor (Chrome drops them), so the bookmark
// copies the live course table instead: every row (both pages; the second page is only hidden),
// with each hidden field's current value written into the copy. Only the table is taken,
// never the page header with the student's name and number.
export function grabTable(doc) {
  const table = doc.getElementById('myForm:offeredCoursesTable')
    || [...doc.querySelectorAll('table[id]')].find((t) => /offeredCoursesTable$/.test(t.id));
  if (!table) return null;
  const copy = table.cloneNode(true);
  const live = table.querySelectorAll('input'), copied = copy.querySelectorAll('input');
  for (let i = 0; i < live.length; i++) copied[i].setAttribute('value', live[i].value == null ? '' : String(live[i].value));
  copy.id = 'myForm:offeredCoursesTable';
  return '<!DOCTYPE html><html><head><meta charset="utf-8"></head><body><form id="myForm">' + copy.outerHTML + '</form></body></html>';
}

// The student's college, major and registration campus, from the page header (public facts of
// the study plan, the same for every student of that major). Only these three: the header also
// holds the name, student number and mobile, which are never read. Each label is checked before
// its value is trusted.
export function grabContext(doc) {
  const t = (id) => { const el = doc.getElementById(id); return el ? String(el.textContent || '').replace(/\s+/g, ' ').trim() : ''; };
  const ctx = {};
  if (t('StudentForm:facName') === 'الكلية') ctx.college = t('StudentForm:facNameText');
  if (t('StudentForm:majorNameText') === 'التخصص') ctx.major = t('StudentForm:majorName');
  const form = doc.getElementById('myForm');
  const campus = form && form.querySelector('.fontTextMain');
  if (campus) ctx.campus = String(campus.textContent || '').replace(/\s+/g, ' ').trim();
  for (const k of Object.keys(ctx)) if (!ctx[k] || ctx[k].length > 80 || /\d{3,}/.test(ctx[k])) delete ctx[k];
  return ctx;
}

// A key for the student, so the same student on several devices counts once. The student number
// is read here, turned into a one-way hash on this device, and only the hash leaves the page; the
// number itself is never sent or kept. The server hashes it again with a secret only it holds,
// so the stored key cannot be turned back into a number. The label is checked first.
export function grabStudentKey(doc) {
  const t = (id) => { const el = doc.getElementById(id); return el ? String(el.textContent || '').replace(/\s+/g, ' ').trim() : ''; };
  if (t('StudentForm:studNoText') !== 'رقم الطالب') return Promise.resolve(null);
  const no = t('StudentForm:studNo').replace(/[٠-٩]/g, (d) => String('٠١٢٣٤٥٦٧٨٩'.indexOf(d)));
  if (!/^\d{6,12}$/.test(no) || !(typeof crypto !== 'undefined' && crypto.subtle)) return Promise.resolve(null);
  return crypto.subtle.digest('SHA-256', new TextEncoder().encode('jadwal-student-v1:' + no))
    .then((b) => Array.from(new Uint8Array(b), (x) => x.toString(16).padStart(2, '0')).join(''))
    .catch(() => null);
}
