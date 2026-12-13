// The owner's dashboard: reads /api/stats (counts only) and draws it. Arabic, right to left, in
// Jadwal's own colours. Every chart has its numbers in a table too (افتح الجدول).
const NONE = '__none__', EMPTY = '__empty__';
const $ = (s, el = document) => el.querySelector(s);
const SVGNS = 'http://www.w3.org/2000/svg';

function h(tag, attrs, ...kids) {
  const el = tag.startsWith('svg:') ? document.createElementNS(SVGNS, tag.slice(4)) : document.createElement(tag);
  for (const [k, v] of Object.entries(attrs || {})) {
    if (v == null || v === false) continue;
    if (k.startsWith('on')) el.addEventListener(k.slice(2), v);
    else if (k === 'class' && !tag.startsWith('svg:')) el.className = v;
    else if (k === 'style') el.style.cssText = v; // not setAttribute: the page's CSP has no inline styles
    else el.setAttribute(k, v === true ? '' : v);
  }
  for (const c of kids.flat(Infinity)) if (c != null && c !== false) el.append(c instanceof Node ? c : String(c));
  return el;
}

// ---------- words and numbers ----------
const NUM = new Intl.NumberFormat('ar-SA-u-nu-latn');
const n = (x) => (x == null || Number.isNaN(x) ? '—' : NUM.format(Math.round(x)));
const pct = (a, b) => (b ? `${Math.round((100 * a) / b)}%` : '—');
const DAYFMT = new Intl.DateTimeFormat('ar-SA-u-ca-gregory-nu-latn', { day: 'numeric', month: 'short', timeZone: 'UTC' });
const DAYLONG = new Intl.DateTimeFormat('ar-SA-u-ca-gregory-nu-latn', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' });
const dayName = (d, long) => (long ? DAYLONG : DAYFMT).format(new Date(d + 'T00:00:00Z'));
const WEEK = ['الأحد', 'الاثنين', 'الثلاثاء', 'الأربعاء', 'الخميس', 'الجمعة', 'السبت'];
const hourName = (x) => { const a = x % 12 || 12; return `${a} ${x < 12 ? 'ص' : 'م'}`; };
function dur(ms) {
  if (ms == null) return '—';
  if (ms < 60e3) return `${Math.round(ms / 1000)} ث`;
  if (ms < 3600e3) { const all = Math.round(ms / 1000), m = Math.floor(all / 60), s = all % 60; return s ? `${m} د ${s} ث` : `${m} د`; }
  return `${(ms / 3600e3).toFixed(1)} س`;
}
const PAGES = { '/': 'الرئيسية', '/import': 'الاستيراد', '/plan': 'الرغبات', '/results': 'النتائج', '/data': 'البيانات', '/terms': 'الشروط', '/privacy': 'الخصوصية', '/refund': 'التبرعات', '/donate': 'التبرع' };
const pageName = (p) => PAGES[p] || p;
function targetName(t) {
  if (!t) return '(بلا نص)';
  if (t.startsWith('link #')) return `رابط ← ${pageName(t.slice(6))}`;
  if (t === 'out chat.whatsapp.com') return 'رابط مجتمع واتساب';
  if (t.startsWith('out ')) return `رابط خارجي: ${t.slice(4)}`;
  return t;
}
const who = (v) => (v == null ? 'لم يستورد بعد' : !v || v === EMPTY ? 'غير مذكور' : v);

// ---------- the filters, kept in the address ----------
const form = $('#filters');
const riyadhToday = () => new Date(Date.now() + 3 * 3600e3).toISOString().slice(0, 10);
const addDays = (d, k) => new Date(Date.parse(d + 'T00:00:00Z') + k * 864e5).toISOString().slice(0, 10);
function readUrl() {
  const q = new URLSearchParams(location.search);
  const to = q.get('to') || riyadhToday();
  return { from: q.get('from') || addDays(to, -29), to, college: q.get('college') || '', major: q.get('major') || '', campus: q.get('campus') || '', term: q.get('term') || '' };
}
function writeUrl(f) {
  const q = new URLSearchParams();
  for (const [k, v] of Object.entries(f)) if (v) q.set(k, v);
  history.replaceState(null, '', '?' + q);
}
let filters = readUrl();
let last = null;

function fillSelect(sel, values, current, all) {
  sel.replaceChildren(h('option', { value: '' }, all), ...values.map(([v, label, count]) => h('option', { value: v, selected: v === current }, count == null ? label : `${label} (${n(count)})`)));
  if (current && !values.some(([v]) => v === current)) sel.append(h('option', { value: current, selected: true }, current));
}
function fillFilters(d) {
  form.from.value = d.filters.from; form.to.value = d.filters.to;
  const sum = (rows, key) => { const m = new Map(); for (const r of rows) { const v = r[key] || EMPTY; m.set(v, (m.get(v) || 0) + r.people); } return [...m].sort((a, b) => b[1] - a[1]); };
  const colleges = sum(d.options, 'college').map(([v, c]) => [v, who(v), c]);
  fillSelect(form.college, [...colleges, [NONE, 'لم يستورد بعد', null]], filters.college, 'كل الكليات');
  const majors = sum(d.options.filter((r) => !filters.college || (r.college || EMPTY) === filters.college), 'major').map(([v, c]) => [v, who(v), c]);
  fillSelect(form.major, majors, filters.major, 'كل التخصصات');
  const campuses = sum(d.options, 'campus').map(([v, c]) => [v, who(v), c]);
  fillSelect(form.campus, campuses, filters.campus, 'كل المقرات');
  fillSelect(form.term, d.terms.map((t) => [t, t, null]), filters.term, d.terms.length ? `أحدث فصل (${d.terms[0]})` : 'لا فصول بعد');
  for (const b of form.querySelectorAll('[data-days]')) b.setAttribute('aria-pressed', String(d.filters.to === riyadhToday() && d.filters.from === addDays(d.filters.to, 1 - Number(b.dataset.days))));
}
form.addEventListener('change', (e) => {
  const k = e.target.name;
  filters[k] = e.target.value;
  if (k === 'college') filters.major = '';
  load();
});
form.addEventListener('click', (e) => {
  const b = e.target.closest('[data-days]');
  if (!b) return;
  filters.to = riyadhToday(); filters.from = addDays(filters.to, 1 - Number(b.dataset.days));
  load();
});
$('#clear').addEventListener('click', () => { filters = { ...readUrlDefaults() }; load(); });
const readUrlDefaults = () => { const to = riyadhToday(); return { from: addDays(to, -29), to, college: '', major: '', campus: '', term: '' }; };
$('#refresh').addEventListener('click', () => load(true));

// ---------- loading ----------
let loading = 0;
async function load() {
  const mine = ++loading;
  writeUrl(filters);
  document.body.classList.add('busy');
  try {
    const res = await fetch('/api/stats' + location.search, { headers: { accept: 'application/json' }, credentials: 'same-origin' });
    if (mine !== loading) return;
    if (res.status === 404 || res.redirected) return show(stateBox('انتهت جلسة الدخول', 'أعد تحميل الصفحة لتسجّل الدخول من جديد عبر Cloudflare Access.'));
    const d = await res.json().catch(() => ({ error: 'unavailable' }));
    if (d.error === 'no-db') return show(stateBox('قاعدة البيانات غير مربوطة', 'اربط قاعدة D1 ‏jadwal-sections بهذا المشروع باسم DB (الإعدادات ← Bindings).'));
    if (d.error === 'no-tables') return show(stateBox('لا جداول بعد', 'الجداول تُنشأ مع أول استيراد في الموقع. لا شيء لعرضه الآن.'));
    if (d.error) return show(stateBox('تعذّر تحميل الأرقام', 'حاول مرة ثانية بعد قليل. التفاصيل في سجلات Cloudflare.'));
    last = d;
    filters = { ...filters, from: d.filters.from, to: d.filters.to, term: filters.term };
    fillFilters(d);
    show(...render(d));
    $('#updated').textContent = `حُدّث ${new Intl.DateTimeFormat('ar-SA-u-nu-latn', { hour: 'numeric', minute: '2-digit', timeZone: 'Asia/Riyadh' }).format(new Date())} بتوقيت الرياض`;
  } catch {
    if (mine === loading) show(stateBox('لا اتصال', 'تحقق من الإنترنت ثم اضغط «تحديث».'));
  } finally { if (mine === loading) document.body.classList.remove('busy'); }
}
const show = (...nodes) => $('#main').replaceChildren(...nodes.filter(Boolean));
const stateBox = (title, text) => h('section', { class: 'card state' }, h('h2', {}, title), h('p', { class: 'muted' }, text));

// ---------- the tooltip ----------
const tip = $('#tip');
function hoverTip(el, lines) {
  const on = (e) => {
    tip.replaceChildren(...lines.map((l, i) => (i === 0 ? h('b', {}, l) : h('div', {}, l))));
    tip.hidden = false;
    const r = (e.touches?.[0]) || e;
    const x = Math.min(window.innerWidth - tip.offsetWidth - 8, Math.max(8, r.clientX - tip.offsetWidth / 2));
    const y = r.clientY - tip.offsetHeight - 14;
    tip.style.transform = `translate(${x}px, ${y < 8 ? r.clientY + 18 : y}px)`;
  };
  el.addEventListener('pointermove', on);
  el.addEventListener('pointerenter', on);
  el.addEventListener('pointerleave', () => { tip.hidden = true; });
  el.addEventListener('focus', (e) => { const b = el.getBoundingClientRect(); on({ clientX: b.left + b.width / 2, clientY: b.top }); });
  el.addEventListener('blur', () => { tip.hidden = true; });
  el.setAttribute('tabindex', '0');
  el.setAttribute('aria-label', lines.join('، '));
}

// ---------- pieces ----------
const card = (title, note, ...body) => h('section', { class: 'card' }, h('div', { class: 'card-head' }, h('h2', {}, title), note ? h('p', { class: 'note' }, note) : null), ...body);
const empty = (text = 'لا شيء في هذه الفترة') => h('p', { class: 'empty' }, text);
function table(head, rows, opts = {}) {
  if (!rows.length) return empty(opts.empty);
  return h('div', { class: 'tbl-wrap' }, h('table', {},
    h('thead', {}, h('tr', {}, head.map((x, i) => h('th', { class: opts.num?.includes(i) ? 'num' : null, scope: 'col' }, x)))),
    h('tbody', {}, rows.map((r) => h('tr', { class: r.cls || null }, (r.cells || r).map((c, i) => h('td', { class: opts.num?.includes(i) ? 'num' : null }, c)))))));
}
const tableView = (label, node) => h('details', { class: 'tv' }, h('summary', {}, label || 'افتح الجدول'), node);
// A bar inside a table cell: its length against the biggest in the column.
const meter = (v, max) => h('span', { class: 'meter' }, h('span', { class: 'meter-bar', style: `inline-size:${max ? Math.max(2, (100 * v) / max) : 0}%` }), h('span', { class: 'meter-n' }, n(v)));

function kpis(d) {
  const t = d.totals, nr = d.newReturning, vt = d.visitTime;
  const tile = (label, value, sub) => h('div', { class: 'kpi' }, h('span', { class: 'kpi-label' }, label), h('b', { class: 'kpi-n' }, value), sub ? h('span', { class: 'kpi-sub' }, sub) : null);
  return h('section', { class: 'kpis', 'aria-label': 'الأرقام الكبرى' },
    tile('الطلاب', n(t.people), `${n(nr.new_people)} جديد · ${n(nr.returning_people)} عائد`),
    tile('الزيارات', n(t.visits), t.people ? `${(t.visits / t.people).toFixed(1)} زيارة لكل طالب` : null),
    tile('استوردوا', n(t.importers), `${pct(t.importers, t.people)} من الطلاب · ${n(t.imports)} مرة`),
    tile('بحثوا عن جدول', n(t.searchers), `${pct(t.searchers, t.people)} من الطلاب · ${n(t.searches)} بحث`),
    tile('حفظوا جدولهم', n(t.savers), `${pct(t.savers, t.people)} من الطلاب · ${n(t.saves)} حفظ`),
    tile('وسيط وقت الزيارة', dur(vt.median), vt.count ? `المتوسط ${dur(vt.avg_ms)} · 90% أقل من ${dur(vt.p90)}` : 'لا وقت مسجّل'));
}

// Bars by day: people (one colour), new people as the darker lower part of each bar.
function dailyChart(d) {
  const days = d.daily;
  if (!days.some((x) => x.people)) return empty();
  const W = 720, H = 220, P = { t: 16, r: 8, b: 28, l: 36 };
  const max = Math.max(...days.map((x) => x.people));
  const top = niceMax(max);
  const bw = (W - P.l - P.r) / days.length;
  const y = (v) => P.t + (H - P.t - P.b) * (1 - v / top);
  const svg = h('svg:svg', { viewBox: `0 0 ${W} ${H}`, class: 'chart', role: 'img', 'aria-label': 'الطلاب كل يوم' });
  for (const g of ticks(top)) {
    svg.append(h('svg:line', { x1: P.l, x2: W - P.r, y1: y(g), y2: y(g), class: 'grid' }), h('svg:text', { x: P.l - 6, y: y(g) + 4, class: 'axis', 'text-anchor': 'end' }, n(g)));
  }
  // Right to left: the first day sits on the right.
  const peak = days.reduce((a, b) => (b.people > a.people ? b : a));
  const every = Math.ceil(days.length / 10);
  days.forEach((x, i) => {
    const cx = W - P.r - (i + 0.5) * bw, w = Math.max(1, Math.min(28, bw - 2));
    const g = h('svg:g', { class: 'bar-hit' });
    g.append(h('svg:rect', { x: cx - bw / 2, y: P.t, width: bw, height: H - P.t - P.b, class: 'hit' }));
    if (x.people) {
      g.append(h('svg:path', { d: roundTop(cx - w / 2, y(x.people), w, y(0) - y(x.people)), class: 'bar' + (x === peak ? ' peak' : '') }));
      if (x.new_people) g.append(h('svg:rect', { x: cx - w / 2, y: y(x.new_people), width: w, height: Math.max(0, y(0) - y(x.new_people) - 0), class: 'bar-new' }));
    }
    if (i % every === 0) g.append(h('svg:text', { x: cx, y: H - 8, class: 'axis', 'text-anchor': 'middle' }, dayName(x.day)));
    hoverTip(g, [dayName(x.day, true), `${n(x.people)} طالب (${n(x.new_people)} جديد)`, `${n(x.visits)} زيارة`, `${n(x.importers)} استوردوا · ${n(x.imports)} استيراد`, `${n(x.searches)} بحث`]);
    svg.append(g);
  });
  svg.append(h('svg:line', { x1: P.l, x2: W - P.r, y1: y(0), y2: y(0), class: 'base' }));
  return h('div', {},
    h('p', { class: 'callout' }, 'أعلى يوم: ', h('b', {}, dayName(peak.day, true)), ` بـ ${n(peak.people)} طالب`),
    h('div', { class: 'legend' }, h('span', { class: 'sw sw-all' }), 'كل الطلاب', h('span', { class: 'sw sw-new' }), 'منهم جدد (أول زيارة لهم)'),
    h('div', { class: 'chart-scroll' }, svg),
    tableView(null, table(['اليوم', 'طلاب', 'جدد', 'زيارات', 'استوردوا', 'استيراد', 'بحث'], [...days].reverse().filter((x) => x.people || x.visits).map((x) => [dayName(x.day, true), n(x.people), n(x.new_people), n(x.visits), n(x.importers), n(x.imports), n(x.searches)]), { num: [1, 2, 3, 4, 5, 6] })));
}
const niceMax = (m) => { if (m <= 5) return 5; const p = 10 ** Math.floor(Math.log10(m)); for (const k of [1, 2, 2.5, 5, 10]) if (k * p >= m) return k * p; return 10 * p; };
const ticks = (top) => [0, top / 4, top / 2, (3 * top) / 4, top].filter((v) => Number.isInteger(v));
const roundTop = (x, y, w, hgt) => { const r = Math.min(4, w / 2, hgt); return `M${x},${y + hgt}V${y + r}Q${x},${y} ${x + r},${y}H${x + w - r}Q${x + w},${y} ${x + w},${y + r}V${y + hgt}Z`; };

// Week day x hour (Riyadh): visits active in that hour. One green, light to dark.
function heatmap(d) {
  if (!d.heat.length) return empty();
  const cell = new Map(d.heat.map((x) => [`${x.wd}-${x.h}`, x]));
  const max = Math.max(...d.heat.map((x) => x.visits));
  const peak = d.heat.reduce((a, b) => (b.visits > a.visits ? b : a));
  const peakHour = d.hours.reduce((a, b) => (b.visits > a.visits ? b : a), { visits: -1 });
  const grid = h('div', { class: 'heat', role: 'grid', 'aria-label': 'الزيارات حسب اليوم والساعة' },
    h('span', { class: 'heat-corner' }),
    Array.from({ length: 24 }, (_, hr) => h('span', { class: 'heat-hour' }, hr % 3 === 0 ? hourName(hr) : '')),
    WEEK.map((name, wd) => [h('span', { class: 'heat-day' }, name), Array.from({ length: 24 }, (_, hr) => {
      const x = cell.get(`${wd}-${hr}`);
      const v = x?.visits || 0;
      const el = h('span', { class: 'heat-cell' + (x === peak ? ' peak' : ''), style: v ? `--a:${(0.12 + 0.88 * (v / max)).toFixed(3)}` : null, 'data-zero': v ? null : '' });
      hoverTip(el, [`${name} ${hourName(hr)} – ${hourName((hr + 1) % 24)}`, `${n(v)} زيارة`, `${n(x?.people || 0)} طالب`]);
      return el;
    })]));
  return h('div', {},
    h('p', { class: 'callout' }, 'أكثر ساعة: ', h('b', {}, `${WEEK[peak.wd]} ${hourName(peak.h)}`), ` (${n(peak.visits)} زيارة). وأكثر ساعة في اليوم عمومًا: `, h('b', {}, hourName(peakHour.h)), ` (${n(peakHour.visits)} زيارة في الفترة).`),
    h('div', { class: 'heat-scroll' }, grid),
    h('div', { class: 'legend' }, 'أقل', h('span', { class: 'ramp' }), 'أكثر', h('span', { class: 'muted' }, ' · الزيارة تُحسب في كل ساعة كان فيها نشاط')),
    tableView(null, table(['الساعة', 'زيارات', 'طلاب'], d.hours.map((x) => [`${hourName(x.h)} – ${hourName((x.h + 1) % 24)}`, n(x.visits), n(x.people)]), { num: [1, 2] })));
}

function funnel(d) {
  const f = d.funnel;
  if (!f.opened) return empty();
  const steps = [['فتحوا الموقع', f.opened], ['استوردوا مقرراتهم', f.imported], ['بحثوا عن جدول', f.searched], ['حفظوا جدولًا (صورة/PDF/تقويم)', f.saved]];
  return h('div', {},
    h('ol', { class: 'funnel' }, steps.map(([label, v], i) => {
      const prev = i ? steps[i - 1][1] : v;
      const li = h('li', {},
        h('div', { class: 'f-row' }, h('span', { class: 'f-label' }, label), h('b', {}, n(v)), h('span', { class: 'muted' }, pct(v, f.opened))),
        h('div', { class: 'f-track' }, h('span', { class: 'f-bar', style: `inline-size:${Math.max(0.5, (100 * v) / f.opened)}%` })),
        i ? h('div', { class: 'f-drop' }, `خرج ${n(prev - v)} (${pct(prev - v, prev)}) بعد الخطوة السابقة`) : null);
      hoverTip(li, [label, `${n(v)} طالب`, `${pct(v, f.opened)} ممن فتحوا الموقع`]);
      return li;
    })),
    h('p', { class: 'note' }, `كل خطوة تشمل من أكمل ما قبلها داخل الفترة نفسها. من بحث بأي حال: ${n(f.any_searched)}، ومن حفظ بأي حال: ${n(f.any_saved)} (بعضهم استورد قبل الفترة).`));
}

function visits(d) {
  const vt = d.visitTime;
  const B = [['أقل من 30 ث', vt.b0], ['30 ث – 2 د', vt.b1], ['2 – 5 د', vt.b2], ['5 – 15 د', vt.b3], ['15 د فأكثر', vt.b4]];
  const maxB = Math.max(...B.map((x) => x[1] || 0));
  const per = d.visitsPerPerson;
  const maxP = Math.max(0, ...per.map((x) => x.people));
  return h('div', { class: 'two' },
    h('div', {}, h('h3', {}, 'مدة الزيارة (وقت الشاشة)'),
      table(['المدة', 'زيارات'], B.map(([a, b]) => [a, meter(b || 0, maxB)]), { num: [] }),
      h('p', { class: 'note' }, `${n(vt.no_time)} زيارة بلا وقت مسجّل (أُغلقت قبل أن يصل وقتها)، وليست في الوسيط.`)),
    h('div', {}, h('h3', {}, 'كم مرة رجع الطالب'),
      table(['زيارات في الفترة', 'طلاب'], per.map((x) => [x.visits >= 10 ? '10 فأكثر' : n(x.visits), meter(x.people, maxP)]), { num: [] })));
}

function majors(d) {
  const key = (r) => [r.college, r.major, r.campus].join('\u0000');
  const rows = new Map();
  for (const r of d.majorsAll) rows.set(key(r), { ...r, active: 0, imported: 0 });
  for (const r of d.majorsActive) {
    const k = key(r);
    rows.set(k, { college: r.college, major: r.major, campus: r.campus, people: 0, devices: 0, imports: 0, from_page: 0, with_key: 0, new_in_range: 0, ...rows.get(k), active: r.active, imported: r.imported });
  }
  const list = [...rows.values()].sort((a, b) => b.active - a.active || b.people - a.people);
  const maxA = Math.max(0, ...list.map((r) => r.active));
  const tot = list.reduce((s, r) => ({ active: s.active + r.active, imported: s.imported + r.imported, people: s.people + r.people, devices: s.devices + r.devices, new_in_range: s.new_in_range + r.new_in_range }), { active: 0, imported: 0, people: 0, devices: 0, new_in_range: 0 });
  const unknown = d.majorsAll.filter((r) => r.major === 'غير معروف').reduce((s, r) => s + r.people, 0);
  const guessed = d.majorsAll.reduce((s, r) => s + (r.people - r.from_page), 0);
  return h('div', {},
    table(['الكلية', 'التخصص', 'المقر', 'نشطون في الفترة', 'استوردوا في الفترة', 'استوردوا لأول مرة في الفترة', 'كل من استورد', 'أجهزتهم', 'من صفحة البوابة'],
      [...list.map((r) => ({ cls: r.college == null ? 'dim' : null, cells: [who(r.college), r.college == null ? '—' : who(r.major), r.college == null ? '—' : who(r.campus), meter(r.active, maxA), n(r.imported), n(r.new_in_range), n(r.people), n(r.devices), r.people ? pct(r.from_page, r.people) : '—'] })),
        { cls: 'total', cells: ['المجموع', '', '', n(tot.active), n(tot.imported), n(tot.new_in_range), n(tot.people), n(tot.devices), ''] }], { num: [4, 5, 6, 7, 8] }),
    h('p', { class: 'note' }, `«من صفحة البوابة»: الكلية والتخصص قرأهما زر الاستيراد من أعلى صفحة البوابة. الباقي (${n(guessed)} طالب) مُخمَّن من رموز المقررات، و«غير معروف» (${n(unknown)}) لم يُعرف تخصصه. «لم يستورد بعد»: زاروا ولم يستوردوا، فلا كلية لهم. «كل من استورد» و«أجهزتهم» لكل الأوقات (الفلاتر تنطبق، التاريخ لا).`));
}

const clickRow = (max) => (c) => [targetName(c.target), pageName(c.page), meter(c.clicks, max), n(c.people)];
function pagesAndClicks(d) {
  const maxV = Math.max(0, ...d.pages.map((p) => p.views));
  const maxC = Math.max(0, ...d.clicks.map((p) => p.clicks));
  return h('div', {},
    h('h3', {}, 'الصفحات والوقت عليها'),
    table(['الصفحة', 'مرات الفتح', 'طلاب', 'متوسط الوقت في الزيارة', 'مجموع الوقت'],
      d.pages.map((p) => [pageName(p.page), meter(p.views, maxV), n(p.people), p.timed_visits ? dur(p.total_ms / p.timed_visits) : '—', dur(p.total_ms)]), { num: [2, 3, 4] }),
    h('h3', {}, 'أكثر الأزرار ضغطًا'),
    table(['الزر أو الرابط', 'في صفحة', 'ضغطات', 'طلاب'], d.clicks.slice(0, 15).map(clickRow(maxC)), { num: [3] }),
    d.clicks.length > 15 ? tableView(`باقي الأزرار (${n(d.clicks.length - 15)})`, table(['الزر أو الرابط', 'في صفحة', 'ضغطات', 'طلاب'], d.clicks.slice(15).map(clickRow(maxC)), { num: [3] })) : null,
    h('p', { class: 'note' }, 'الزر بكلماته كما يظهر للطالب (الكلمات الإنجليزية مدموجة مع العربية). الوقت: ما بقيت الصفحة ظاهرة على الشاشة فقط.'));
}

function imports(d) {
  const t = d.importWays.reduce((s, r) => s + r.people, 0);
  const by = (pred) => d.importWays.filter(pred).reduce((s, r) => s + r.people, 0);
  const s = d.search;
  return h('div', { class: 'two' },
    h('div', {}, h('h3', {}, 'الاستيراد'),
      table(['', 'طلاب', 'النسبة'], [
        ['قرأ الكلية والتخصص من البوابة', n(by((r) => r.source === 'page')), pct(by((r) => r.source === 'page'), t)],
        ['خُمّن التخصص من المقررات', n(by((r) => r.source !== 'page')), pct(by((r) => r.source !== 'page'), t)],
        ['معه مفتاح طالب (يُجمع على أكثر من جهاز)', n(by((r) => r.has_key)), pct(by((r) => r.has_key), t)],
        ['أجهزة استوردت', n(d.importWays.reduce((a, r) => a + r.devices, 0)), ''],
        ['مرات الاستيراد (كل الأوقات)', n(d.importWays.reduce((a, r) => a + r.imports, 0)), ''],
      ], { num: [1, 2] }),
      h('p', { class: 'note' }, 'طريقة الاستيراد الوحيدة الآن هي زر الاستيراد (الإشارة المرجعية)، فلا يوجد تقسيم حسب الطريقة. نوع الجهاز (جوال/كمبيوتر) لا يُسجَّل أصلًا.')),
    h('div', {}, h('h3', {}, 'البحث عن جدول'),
      table(['', ''], [
        ['مرات البحث', n(s.searches)],
        ['متوسط وقت البحث على جهاز الطالب', dur(s.avg_ms)],
        ['متوسط عدد الجداول الناتجة', s.avg_found == null ? '—' : s.avg_found.toFixed(1)],
        ['بحث بلا أي جدول', `${n(s.none_found)} (${pct(s.none_found, s.searches)})`],
      ], { num: [1] })));
}

function courses(d) {
  const groups = new Map();
  for (const r of d.courses) { const k = `${who(r.college)} · ${who(r.major)}`; groups.set(k, [...(groups.get(k) || []), r]); }
  const max = Math.max(0, ...d.coursesAll.map((c) => c.people));
  return h('div', {},
    table(['المقرر', 'الاسم', 'طلاب استوردوه'], d.coursesAll.map((c) => [c.code, c.name, meter(c.people, max)]), { empty: 'لا مقررات لهذا الفصل' }),
    groups.size ? h('h3', {}, 'حسب التخصص') : null,
    [...groups].map(([k, rows]) => h('details', { class: 'tv' }, h('summary', {}, k, h('span', { class: 'muted' }, ` · ${rows.length} مقررات`)),
      table(['#', 'المقرر', 'الاسم', 'طلاب'], rows.map((r) => [n(r.rk), r.code, r.name, n(r.people)]), { num: [0, 3] }))),
    h('p', { class: 'note' }, `الفصل ${d.filters.term || '—'}. الطالب يُحسب مرة لكل مقرر مهما استورد. تاريخ الفترة لا ينطبق هنا (المقررات بلا تاريخ).`));
}

function sections(d) {
  const s = d.sections;
  return h('div', {},
    h('div', { class: 'mini-kpis' },
      h('div', {}, h('b', {}, n(s.sections)), 'شعبة'), h('div', {}, h('b', {}, n(s.courses)), 'مقرر'),
      h('div', {}, h('b', {}, n(s.closed)), `مغلقة (${pct(s.closed, s.sections)})`), h('div', {}, h('b', {}, s.last_seen ? dayName(s.last_seen) : '—'), 'آخر تأكيد')),
    h('div', { class: 'two' },
      h('div', {}, h('h3', {}, 'أكثر المقررات شعبًا مغلقة'),
        table(['المقرر', 'الاسم', 'مغلقة', 'من'], d.closedCourses.map((c) => [c.code, c.name, n(c.closed), n(c.sections)]), { num: [2, 3], empty: 'لا شعب مغلقة' })),
      h('div', {}, h('h3', {}, 'تغيّرت في الفترة'),
        table(['المقرر', 'الاسم', 'يوم التغيير'], d.changes.map((c) => [c.code, c.name || '—', dayName(c.day, true)]), { empty: 'لم يتغير أي مقرر في هذه الفترة' }),
        h('h3', {}, 'بانتظار تأكيد طالب ثانٍ'),
        table(['المقرر', 'أول ما وصل', 'طلاب أرسلوه'], d.pending.map((c) => [c.code, dayName(c.day, true), n(c.votes)]), { num: [2], empty: 'لا شيء ينتظر' }))),
    h('p', { class: 'note' }, 'الشعب لكل الطلاب، فلا تنطبق عليها فلاتر الكلية والتخصص. النسخة الجديدة من شعب المقرر لا تظهر للطلاب حتى يرسلها طالبان مختلفان.'));
}

function community(d) {
  const c = d.community;
  const joins = c.join_clicks + c.joined_clicks;
  return h('div', {},
    table(['', 'مرات', 'طلاب'], [
      ['ظهرت نافذة المجتمع', n(c.shown), n(c.shown_people)],
      ['ضغطوا «انضم» في النافذة', n(c.join_clicks), ''],
      ['ضغطوا «انضممت»', n(c.joined_clicks), ''],
      ['ضغطوا «لاحقًا»', n(c.later_clicks), ''],
      ['انضموا من النافذة (انضم أو انضممت)', n(joins), n(c.joined_people)],
      ['كل نقرات رابط واتساب (النافذة والبطاقة والرئيسية)', n(c.whatsapp_clicks), n(c.whatsapp_people)],
    ], { num: [1, 2] }),
    h('p', { class: 'callout' }, 'نسبة الانضمام من النافذة: ', h('b', {}, c.shown ? pct(joins, c.shown) : '—'), c.shown ? ' من مرات الظهور' : ''),
    h('p', { class: 'note' }, 'تسجيل ظهور النافذة يبدأ مع تحديث الموقع الحالي، فما قبله يظهر صفرًا. إغلاق النافذة بالضغط خارجها لا يُسجَّل.'));
}

function footer(d) {
  const s = d.span || {};
  const fmt = (ms) => (ms ? new Intl.DateTimeFormat('ar-SA-u-ca-gregory-nu-latn', { dateStyle: 'medium', timeStyle: 'short', timeZone: 'Asia/Riyadh' }).format(new Date(ms)) : '—');
  return h('footer', { class: 'foot' },
    h('p', {}, `البيانات من ${fmt(s.first_ts)} إلى ${fmt(s.last_ts)} (بتوقيت الرياض) · الموقع الحقيقي فقط، بلا التجريبي والعينة.`),
    h('p', {}, '«طالب»: مفتاح الطالب إن وُجد (نفس الطالب على أكثر من جهاز يُحسب مرة)، وإلا رقم المتصفح العشوائي. لا أسماء ولا أرقام جامعية.'),
    h('p', {}, `هذا التحميل قرأ ${n(d.rowsRead)} صفًا من قاعدة البيانات (الحد المجاني 5 ملايين في اليوم).`));
}

function render(d) {
  const f = d.filters;
  const scope = [f.college && who(f.college === NONE ? null : f.college), f.major && who(f.major), f.campus && who(f.campus)].filter(Boolean).join(' · ');
  return [
    d.sample ? h('p', { class: 'sample' }, 'بيانات مُختلَقة للمعاينة فقط، ليست أرقام جدول الحقيقية.') : null,
    h('div', { class: 'range' }, h('h1', {}, `${dayName(f.from, true)} – ${dayName(f.to, true)}`), scope ? h('span', { class: 'chip' }, scope) : null),
    kpis(d),
    card('كل يوم', 'بتوقيت الرياض. الطالب «جديد» في يوم أول زيارة له على الإطلاق.', dailyChart(d)),
    card('أوقات الذروة', 'الزيارات حسب يوم الأسبوع والساعة (الرياض).', heatmap(d)),
    card('رحلة الطالب', 'من فتح الموقع حتى حفظ الجدول، ومن خرج عند كل خطوة.', funnel(d)),
    card('الزيارات', null, visits(d)),
    card('الطلاب حسب الكلية والتخصص والمقر', null, majors(d)),
    card('الصفحات والأزرار', null, pagesAndClicks(d)),
    card('الاستيراد والبحث', null, imports(d)),
    card('المقررات الأكثر استيرادًا', null, courses(d)),
    card('الشعب', `الفصل ${f.term || '—'}.`, sections(d)),
    card('نافذة مجتمع واتساب', null, community(d)),
    footer(d),
  ];
}

load();
