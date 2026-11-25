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
