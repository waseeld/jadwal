// The students' feedback in the owner's dashboard: read it, reply (the reply shows on the sending
// browser's next visit), mark it done. Reads and writes /api/stats/feedback (behind Cloudflare Access).
// Everything students wrote is shown with textContent only, never as HTML.
const MAX_REPLY = 1000;
const SECTIONS = { site: 'الموقع كامل', home: 'الرئيسية', import: 'الاستيراد', plan: 'الرغبات', results: 'النتائج', data: 'البيانات', donate: 'التبرع', other: 'أخرى' };
const REASONS = { bug: 'مشكلة أو خطأ', import: 'الاستيراد ما اشتغل', wrong: 'معلومة أو نتيجة غلط', slow: 'بطء أو تعليق', design: 'الشكل والتصميم', idea: 'اقتراح أو فكرة', thanks: 'شكر', other: 'أخرى' };
const KINDS = { phone: 'جوال', tablet: 'تابلت', computer: 'كمبيوتر' };
const MODES = { sample: 'البيانات التجريبية', demo: 'الموقع التجريبي' };
const FILTERS = [['new', 'جديدة'], ['replied', 'تم الرد'], ['', 'الكل']];

function h(tag, attrs, ...kids) {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs || {})) {
    if (v == null || v === false) continue;
    if (k.startsWith('on')) el.addEventListener(k.slice(2), v);
    else if (k === 'class') el.className = v;
    else el.setAttribute(k, v === true ? '' : v);
  }
  for (const c of kids.flat(Infinity)) if (c != null && c !== false) el.append(c instanceof Node ? c : document.createTextNode(String(c)));
  return el;
}
const NUM = new Intl.NumberFormat('ar-SA-u-nu-latn');
const WHEN = new Intl.DateTimeFormat('ar-SA-u-ca-gregory-nu-latn', { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit', timeZone: 'Asia/Riyadh' });
const when = (ts) => (Number.isFinite(ts) ? WHEN.format(new Date(ts)) : '');
const len = (s) => [...String(s).trim()].length;

// The place on the page: the dashboard's own «الملاحظات» section, or one made after the numbers.
function mount() {
  let sec = document.getElementById('feedback');
  if (!sec) {
    sec = h('section', { id: 'feedback', class: 'group fb-group', 'aria-labelledby': 'fb-h' },
      h('div', { class: 'group-head' }, h('h2', { id: 'fb-h' }, 'الملاحظات')));
    const main = document.getElementById('main');
    (main?.parentNode || document.body).insertBefore(sec, main ? main.nextSibling : null);
  }
  const box = h('div', { class: 'fb-admin', 'aria-live': 'polite' });
  sec.append(box);
  return box;
}

let box, status = 'new', data = null, loading = 0;
const openReply = new Set(); // rows whose reply box is open (kept across reloads)

async function load() {
  const mine = ++loading;
  box.classList.add('is-busy');
  try {
    const r = await fetch('/api/stats/feedback' + (status ? '?status=' + encodeURIComponent(status) : ''), { headers: { accept: 'application/json' }, credentials: 'same-origin' });
    if (mine !== loading) return;
    if (r.status === 404 || r.redirected) return draw(note('انتهت جلسة الدخول. أعد تحميل الصفحة.'));
    const d = await r.json().catch(() => ({ error: 'unavailable' }));
    if (d.error) return draw(note(d.error === 'no-db' ? 'قاعدة البيانات غير مربوطة.' : 'تعذّر تحميل الملاحظات. حاول بعد قليل.'));
    data = d;
    draw(...render(d));
  } catch {
    if (mine === loading) draw(note('لا اتصال. تحقق من الإنترنت ثم حدّث.'));
  } finally { if (mine === loading) box.classList.remove('is-busy'); }
}
const draw = (...nodes) => box.replaceChildren(toolbar(), ...nodes.filter(Boolean));
const note = (text) => h('p', { class: 'empty' }, text);

function toolbar() {
  const c = data?.counts || { total: 0, fresh: 0, replied: 0 };
  const n = { new: c.fresh, replied: c.replied, '': c.total };
  return h('div', { class: 'fb-bar' },
    h('div', { class: 'presets', role: 'group', 'aria-label': 'عرض' }, FILTERS.map(([k, label]) =>
      h('button', { type: 'button', 'aria-pressed': String(status === k), onclick: () => { status = k; load(); } }, label, ' ', h('span', { class: 'fb-n' }, NUM.format(n[k] || 0))))),
    h('button', { type: 'button', class: 'btn ghost', onclick: load }, 'تحديث'));
}

// Counts by section and by reason, for the rows shown.
function breakdown(items) {
  const count = (key, names) => {
    const m = new Map();
    for (const x of items) m.set(x[key], (m.get(x[key]) || 0) + 1);
    const max = Math.max(1, ...m.values());
    return h('ul', { class: 'fb-bd' }, [...m].sort((a, b) => b[1] - a[1]).map(([k, v]) =>
      h('li', {}, h('span', { class: 'fb-bd-name' }, names[k] || k), h('span', { class: 'fb-bd-bar' }, h('i', { class: 'w' + Math.max(1, Math.round((10 * v) / max)) })), h('b', {}, NUM.format(v)))));
  };
  return h('div', { class: 'fb-bds' },
    h('div', { class: 'card fb-bd-card' }, h('h3', {}, 'حسب القسم'), count('section', SECTIONS)),
    h('div', { class: 'card fb-bd-card' }, h('h3', {}, 'حسب السبب'), count('reason', REASONS)));
}

function render(d) {
  if (!d.items.length) return [note(status === 'new' ? 'لا ملاحظات جديدة. 🎉' : 'لا ملاحظات هنا بعد.')];
  return [breakdown(d.items), h('div', { class: 'fb-list' }, d.items.map(item))];
}

async function send(body, btn, errEl) {
  btn.disabled = true; errEl.hidden = true;
  try {
    const r = await fetch('/api/stats/feedback', { method: 'POST', credentials: 'same-origin', headers: { 'content-type': 'application/json', accept: 'application/json' }, body: JSON.stringify(body) });
    const out = await r.json().catch(() => ({}));
    if (!r.ok || !out.ok) throw new Error(out.error || String(r.status));
    return true;
  } catch (e) {
    errEl.textContent = /invalid/.test(e.message) ? 'الرد فيه شيء غير مقبول أو أطول من 1000 حرف.' : 'ما انحفظ. حاول مرة ثانية.';
    errEl.hidden = false;
    return false;
  } finally { btn.disabled = false; }
}

function item(x) {
  const who = [x.college, x.major].filter(Boolean).join(' · ') || (x.college == null ? 'لم يستورد بعد' : 'غير معروف');
  const err = h('p', { class: 'fb-err', role: 'alert', hidden: true });
  const area = h('textarea', { rows: '3', maxlength: String(MAX_REPLY), dir: 'auto', placeholder: 'اكتب ردّك… يظهر للطالب أول ما يفتح الموقع.', 'aria-label': `الرد على الملاحظة ${x.id}` });
  area.value = x.reply || '';
  const counter = h('span', { class: 'fb-count', dir: 'ltr' }, `${len(area.value)} / ${MAX_REPLY}`);
  area.addEventListener('input', () => { counter.textContent = `${len(area.value)} / ${MAX_REPLY}`; });
  const saveBtn = h('button', { type: 'button', class: 'btn primary', onclick: async () => {
    if (!len(area.value)) { err.textContent = 'اكتب الرد أولاً.'; err.hidden = false; return; }
    if (await send({ id: x.id, reply: area.value }, saveBtn, err)) { openReply.delete(x.id); load(); }
  } }, x.reply ? 'احفظ التعديل' : 'أرسل الرد');
  const editor = h('div', { class: 'fb-editor' }, area, h('div', { class: 'fb-editor-row' }, counter, h('div', { class: 'fb-editor-btns' },
    x.reply ? h('button', { type: 'button', class: 'btn ghost danger', onclick: async (e) => { if (confirm('تسحب الرد؟ ما راح يظهر للطالب.') && await send({ id: x.id, reply: '' }, e.currentTarget, err)) load(); } }, 'اسحب الرد') : null,
    h('button', { type: 'button', class: 'btn ghost', onclick: () => { openReply.delete(x.id); load(); } }, 'إلغاء'),
    saveBtn)), err);
  const showEditor = openReply.has(x.id);
  const toggle = h('button', { type: 'button', class: 'btn' + (x.reply ? ' ghost' : ' primary'), onclick: () => { openReply.add(x.id); draw(...render(data)); box.querySelector(`[data-id="${x.id}"] textarea`)?.focus(); } }, x.reply ? 'عدّل الرد' : 'رُد');
  const done = h('button', { type: 'button', class: 'btn ghost', onclick: async (e) => { if (await send({ id: x.id, status: x.status === 'done' ? 'new' : 'done' }, e.currentTarget, err)) load(); } },
    x.status === 'done' ? 'أعدها جديدة' : 'تم ✓');
  const seen = x.reply ? (x.seen_ts && x.seen_ts >= x.reply_ts ? `شافه الطالب ${when(x.seen_ts)}` : 'لم يظهر للطالب بعد') : '';

  return h('article', { class: 'card fb-item' + (x.status === 'new' ? ' is-new' : ''), 'data-id': String(x.id) },
    h('header', { class: 'fb-item-head' },
      h('div', { class: 'fb-tags' },
        h('span', { class: 'chip' }, SECTIONS[x.section] || x.section),
        h('span', { class: 'chip fb-reason' }, REASONS[x.reason] || x.reason),
        x.status === 'new' ? h('span', { class: 'fb-new' }, 'جديدة') : null),
      h('span', { class: 'muted fb-when' }, `#${NUM.format(x.id)} · ${when(x.ts)}`)),
    x.text ? h('p', { class: 'fb-text', dir: 'auto' }, x.text) : h('p', { class: 'fb-text muted' }, '(بلا وصف)'),
    h('p', { class: 'fb-meta muted' },
      h('span', {}, who), x.campus ? h('span', {}, x.campus) : null, KINDS[x.kind] ? h('span', {}, KINDS[x.kind]) : null,
      x.lang === 'en' ? h('span', {}, 'بالإنجليزي') : null, MODES[x.mode] ? h('span', {}, MODES[x.mode]) : null,
      h('span', {}, `المرسل ${NUM.format(x.sender)}${x.fromSender > 1 ? ` (${NUM.format(x.fromSender)} ملاحظات)` : ''}`)),
    x.reply && !showEditor ? h('div', { class: 'fb-reply-shown', dir: 'auto' }, h('small', {}, `ردّك · ${when(x.reply_ts)} · ${seen}`), h('span', {}, x.reply)) : null,
    showEditor ? editor : h('div', { class: 'fb-item-actions' }, toggle, done, err));
}

box = mount();
load();
