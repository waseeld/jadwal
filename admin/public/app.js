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
// Heat colours by rank, not by size, always in five shades: the non-zero cells are cut into five
// groups of about equal size, from the fewest to the most, so one very busy hour does not fade every
// other cell. Equal values always share a shade. When many cells share a few small values (1, 1, 1,
// 2 ...) the cut is made over the different values instead, so the five shades are still used.
// With fewer than five different values, each value gets its own shade, spread from light to dark.
const SHADES = [0.16, 0.36, 0.56, 0.78, 1];
export function bands(values) {
  const v = values.filter((x) => x > 0).sort((a, b) => a - b);
  if (!v.length) return { alpha: () => 0, key: [] };
  const distinct = [...new Set(v)];
  let groups; // arrays of distinct values, lightest first
  if (distinct.length <= 5) groups = distinct.map((x) => [x]);
  else {
    // By cell count: each distinct value goes to the fifth its middle cell falls in.
    const at = new Map();
    v.forEach((x, i) => { if (!at.has(x)) at.set(x, [i, i]); at.get(x)[1] = i; });
    groups = Array.from({ length: 5 }, () => []);
    for (const x of distinct) { const [i, j] = at.get(x); groups[Math.min(4, Math.floor((5 * (i + j) / 2) / v.length))].push(x); }
    // Ties can leave a fifth empty: then cut the different values themselves into five.
    if (groups.some((g) => !g.length)) groups = Array.from({ length: 5 }, (_, k) => distinct.slice(Math.floor((k * distinct.length) / 5), Math.floor(((k + 1) * distinct.length) / 5)));
  }
  const shadeOf = (k) => SHADES[groups.length === 1 ? 4 : Math.round((k * 4) / (groups.length - 1))];
  const step = new Map();
  groups.forEach((g, k) => g.forEach((x) => step.set(x, k)));
  const alpha = (x) => (x > 0 ? shadeOf(step.get(x) ?? groups.length - 1) : 0);
  const key = groups.map((g, k) => ({ from: g[0], to: g.at(-1), a: shadeOf(k) }));
  return { alpha, key };
}
// The key under a heat map: one swatch per step with its range.
const bandKey = (b, fmt, cls = '') => h('div', { class: 'bkey' }, b.key.map((k) => h('span', { class: 'bk' },
  h('span', { class: 'bk-sw ' + cls, style: `--a:${k.a.toFixed(3)}` }), k.from === k.to ? fmt(k.from) : `${fmt(k.from)}–${fmt(k.to)}`)));

function heatmap(d) {
  if (!d.heat.length) return empty();
  const cell = new Map(d.heat.map((x) => [`${x.wd}-${x.h}`, x]));
  const b = bands(d.heat.map((x) => x.visits));
  const peak = d.heat.reduce((a, b) => (b.visits > a.visits ? b : a));
  const peakHour = d.hours.reduce((a, b) => (b.visits > a.visits ? b : a), { visits: -1 });
  const grid = h('div', { class: 'heat', role: 'grid', 'aria-label': 'الزيارات حسب اليوم والساعة' },
    h('span', { class: 'heat-corner' }),
    Array.from({ length: 24 }, (_, hr) => h('span', { class: 'heat-hour' }, hr % 3 === 0 ? hourName(hr) : '')),
    WEEK.map((name, wd) => [h('span', { class: 'heat-day' }, name), Array.from({ length: 24 }, (_, hr) => {
      const x = cell.get(`${wd}-${hr}`);
      const v = x?.visits || 0;
      const el = h('span', { class: 'heat-cell' + (x === peak ? ' peak' : ''), style: v ? `--a:${b.alpha(v).toFixed(3)}` : null, 'data-zero': v ? null : '' });
      hoverTip(el, [`${name} ${hourName(hr)} – ${hourName((hr + 1) % 24)}`, `${n(v)} زيارة`, `${n(x?.people || 0)} طالب`]);
      return el;
    })]));
  return h('div', {},
    h('p', { class: 'callout' }, 'أكثر ساعة: ', h('b', {}, `${WEEK[peak.wd]} ${hourName(peak.h)}`), ` (${n(peak.visits)} زيارة). وأكثر ساعة في اليوم عمومًا: `, h('b', {}, hourName(peakHour.h)), ` (${n(peakHour.visits)} زيارة في الفترة).`),
    h('div', { class: 'heat-scroll' }, grid),
    h('div', { class: 'legend' }, 'زيارات:', bandKey(b, n), h('span', { class: 'muted' }, ' · الدرجات بالترتيب: كل درجة خُمس الساعات تقريبًا · الزيارة تُحسب في كل ساعة كان فيها نشاط')),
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

// ---------- chart pieces (HTML bars and small SVGs, each with its numbers on hover) ----------
// Horizontal bars: one row per item. `track` (optional) is drawn light behind the value: the whole
// the value is part of (e.g. everyone who ever imported, behind those active now).
function hbars(items, opts = {}) {
  if (!items.length) return empty(opts.empty);
  const max = Math.max(1, ...items.map((x) => Math.max(x.value, x.track || 0)));
  return h('ol', { class: 'hb' + (opts.wide ? ' wide' : '') }, items.map((x) => {
    const li = h('li', {},
      h('span', { class: 'hb-label' }, h('span', { class: 'hb-name' }, x.label), x.sub ? h('small', {}, x.sub) : null),
      h('span', { class: 'hb-track' },
        x.track ? h('span', { class: 'hb-bg', style: `inline-size:${(100 * x.track) / max}%` }) : null,
        h('span', { class: 'hb-bar' + (x.cls ? ' ' + x.cls : ''), style: `inline-size:${x.value ? Math.max(1.5, (100 * x.value) / max) : 0}%` })),
      h('b', { class: 'hb-n' }, x.text ?? n(x.value)));
    hoverTip(li, x.tip || [x.label, n(x.value)]);
    return li;
  }));
}
// A ring cut into parts (2 to 4), named beside it with their numbers.
const RING = ['c-1', 'c-2', 'c-3', 'c-4'];
function donut(parts, center, label) {
  const total = parts.reduce((s, p) => s + p.value, 0);
  const R = 42, C = 2 * Math.PI * R;
  const svg = h('svg:svg', { viewBox: '0 0 100 100', class: 'donut', role: 'img', 'aria-label': label });
  svg.append(h('svg:circle', { cx: 50, cy: 50, r: R, class: 'd-empty' }));
  let at = 0;
  parts.forEach((p, i) => {
    if (!p.value || !total) return;
    const len = (C * p.value) / total, gap = parts.filter((x) => x.value).length > 1 ? 1.2 : 0;
    const arc = h('svg:circle', { cx: 50, cy: 50, r: R, class: 'd-arc ' + (p.cls || RING[i]), 'stroke-dasharray': `${Math.max(0.1, len - gap)} ${C}`, 'stroke-dashoffset': -at, transform: 'rotate(-90 50 50)' });
    hoverTip(arc, [p.label, `${n(p.value)} (${pct(p.value, total)})`]);
    svg.append(arc);
    at += len;
  });
  return h('div', { class: 'donut-box' },
    h('div', { class: 'donut-wrap' }, svg, h('span', { class: 'donut-c' }, h('b', {}, center ?? n(total)), h('small', {}, label))),
    h('ul', { class: 'd-legend' }, parts.map((p, i) => h('li', {}, h('span', { class: 'sw ' + (p.cls || RING[i]) }), h('span', {}, p.label), h('b', {}, n(p.value)), h('small', {}, pct(p.value, total))))));
}
// Upright bars for a few ordered groups (durations, visit counts).
function columns(items) {
  const max = Math.max(1, ...items.map((x) => x.value));
  return h('div', { class: 'cols' }, items.map((x) => {
    const c = h('div', { class: 'col' }, h('b', {}, n(x.value)), h('span', { class: 'col-bar', style: `block-size:${x.value ? Math.max(3, (100 * x.value) / max) : 0}%` }), h('small', {}, x.label));
    hoverTip(c, x.tip || [x.label, n(x.value)]);
    return c;
  }));
}
// Two parts of one whole side by side in one bar.
function split(a, b, la, lb) {
  const t = a + b;
  return h('div', { class: 'split' },
    h('div', { class: 'split-bar' }, h('span', { class: 'c-1', style: `inline-size:${t ? (100 * a) / t : 0}%` }), h('span', { class: 'c-2', style: `inline-size:${t ? (100 * b) / t : 0}%` })),
    h('div', { class: 'split-legend' }, h('span', {}, h('span', { class: 'sw c-1' }), `${la} `, h('b', {}, n(a)), ` (${pct(a, t)})`), h('span', {}, h('span', { class: 'sw c-2' }), `${lb} `, h('b', {}, n(b)), ` (${pct(b, t)})`)));
}

function visits(d) {
  const vt = d.visitTime, nr = d.newReturning;
  const B = [['أقل من ½ د', vt.b0], ['½ – 2 د', vt.b1], ['2 – 5 د', vt.b2], ['5 – 15 د', vt.b3], ['+15 د', vt.b4]];
  return h('div', {},
    h('h3', {}, 'جدد أم عائدون'),
    split(nr.new_people || 0, nr.returning_people || 0, 'جدد (أول زيارة في الفترة)', 'عائدون (زاروا قبلها)'),
    h('div', { class: 'two' },
      h('div', {}, h('h3', {}, 'كم تطول الزيارة (وقت الشاشة)'),
        columns(B.map(([label, v]) => ({ label, value: v || 0, tip: [label, `${n(v)} زيارة (${pct(v, vt.count)})`] }))),
        h('p', { class: 'note' }, `الوسيط ${dur(vt.median)}. و${n(vt.no_time)} زيارة بلا وقت مسجّل (أُغلقت قبل أن يصل وقتها) ليست هنا.`)),
      h('div', {}, h('h3', {}, 'كم مرة رجع الطالب في الفترة'),
        columns(d.visitsPerPerson.map((x) => ({ label: x.visits >= 10 ? '+10' : String(x.visits), value: x.people, tip: [`${x.visits >= 10 ? '10 زيارات فأكثر' : `${x.visits} زيارة`}`, `${n(x.people)} طالب`] }))))));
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
  const tot = list.reduce((s, r) => ({ active: s.active + r.active, imported: s.imported + r.imported, people: s.people + r.people, devices: s.devices + r.devices, new_in_range: s.new_in_range + r.new_in_range }), { active: 0, imported: 0, people: 0, devices: 0, new_in_range: 0 });
  const unknown = d.majorsAll.filter((r) => r.major === 'غير معروف').reduce((s, r) => s + r.people, 0);
  const guessed = d.majorsAll.reduce((s, r) => s + (r.people - r.from_page), 0);
  // The colleges as one strip: each college's share of everyone active.
  const colleges = new Map();
  for (const r of list) colleges.set(r.college, (colleges.get(r.college) || 0) + r.active);
  const cl = [...colleges].filter(([, v]) => v).sort((a, b) => b[1] - a[1]);
  const strip = h('div', { class: 'strip' }, cl.map(([c, v], i) => {
    const seg = h('span', { class: 'strip-seg ' + (c == null ? 'c-none' : `c-${(i % 4) + 1}`), style: `flex-grow:${v}` }, h('span', {}, who(c)), h('b', {}, pct(v, tot.active)));
    hoverTip(seg, [who(c), `${n(v)} طالب نشط (${pct(v, tot.active)})`]);
    return seg;
  }));
  return h('div', {},
    cl.length ? strip : null,
    h('div', { class: 'legend' }, h('span', { class: 'sw sw-act' }), 'نشطون في الفترة', h('span', { class: 'sw sw-bg' }), 'كل من استورد (كل الأوقات)'),
    hbars(list.map((r) => ({
      label: r.college == null ? 'لم يستورد بعد' : `${who(r.college)} · ${who(r.major)}`, sub: r.college == null ? 'زاروا بلا استيراد' : who(r.campus),
      value: r.active, track: r.people, cls: r.college == null ? 'dim' : null,
      tip: [r.college == null ? 'لم يستورد بعد' : `${who(r.college)} · ${who(r.major)} · ${who(r.campus)}`, `${n(r.active)} نشط في الفترة`, `${n(r.imported)} استوردوا في الفترة`, `${n(r.new_in_range)} أول استيراد لهم في الفترة`, `${n(r.people)} استوردوا كل الأوقات على ${n(r.devices)} جهاز`, r.people ? `${pct(r.from_page, r.people)} من صفحة البوابة` : ''].filter(Boolean),
    })), { wide: true }),
    tableView(null, table(['الكلية', 'التخصص', 'المقر', 'نشطون في الفترة', 'استوردوا في الفترة', 'أول استيراد في الفترة', 'كل من استورد', 'أجهزتهم', 'من صفحة البوابة'],
      [...list.map((r) => ({ cls: r.college == null ? 'dim' : null, cells: [who(r.college), r.college == null ? '—' : who(r.major), r.college == null ? '—' : who(r.campus), n(r.active), n(r.imported), n(r.new_in_range), n(r.people), n(r.devices), r.people ? pct(r.from_page, r.people) : '—'] })),
        { cls: 'total', cells: ['المجموع', '', '', n(tot.active), n(tot.imported), n(tot.new_in_range), n(tot.people), n(tot.devices), ''] }], { num: [3, 4, 5, 6, 7, 8] })),
    h('p', { class: 'note' }, `«من صفحة البوابة»: الكلية والتخصص قرأهما زر الاستيراد من أعلى صفحة البوابة. الباقي (${n(guessed)} طالب) مُخمَّن من رموز المقررات، و«غير معروف» (${n(unknown)}) لم يُعرف تخصصه. «لم يستورد بعد»: زاروا ولم يستوردوا، فلا كلية لهم.`));
}

function pagesAndClicks(d) {
  const pages = d.pages;
  const avg = (p) => (p.timed_visits ? p.total_ms / p.timed_visits : 0);
  const top = d.clicks.slice(0, 12);
  return h('div', {},
    h('div', { class: 'two' },
      h('div', {}, h('h3', {}, 'مرات فتح كل صفحة'),
        hbars(pages.map((p) => ({ label: pageName(p.page), value: p.views, tip: [pageName(p.page), `${n(p.views)} مرة فتح`, `${n(p.people)} طالب`] })))),
      h('div', {}, h('h3', {}, 'متوسط الوقت عليها في الزيارة'),
        hbars([...pages].sort((a, b) => avg(b) - avg(a)).map((p) => ({ label: pageName(p.page), value: avg(p), text: dur(p.timed_visits ? avg(p) : null), cls: 'brass', tip: [pageName(p.page), `المتوسط ${dur(avg(p))} في الزيارة`, `مجموع ${dur(p.total_ms)} في ${n(p.timed_visits)} زيارة`] }))))),
    h('h3', {}, 'أكثر الأزرار ضغطًا'),
    hbars(top.map((c) => ({ label: targetName(c.target), sub: pageName(c.page), value: c.clicks, tip: [targetName(c.target), `في ${pageName(c.page)}`, `${n(c.clicks)} ضغطة من ${n(c.people)} طالب`] })), { wide: true }),
    d.clicks.length > 12 ? tableView(`كل الأزرار (${n(d.clicks.length)})`, table(['الزر أو الرابط', 'في صفحة', 'ضغطات', 'طلاب'], d.clicks.map((c) => [targetName(c.target), pageName(c.page), n(c.clicks), n(c.people)]), { num: [2, 3] })) : null,
    h('p', { class: 'note' }, 'الزر بكلماته كما يظهر للطالب (الكلمات الإنجليزية مدموجة مع العربية). الوقت: ما بقيت الصفحة ظاهرة على الشاشة فقط.'));
}

function imports(d) {
  const by = (pred) => d.importWays.filter(pred).reduce((s, r) => s + r.people, 0);
  const s = d.search;
  const tile = (v, label) => h('div', {}, h('b', {}, v), label);
  return h('div', { class: 'two' },
    h('div', {}, h('h3', {}, 'من أين عرفنا التخصص'),
      donut([{ label: 'من صفحة البوابة', value: by((r) => r.source === 'page') }, { label: 'مُخمَّن من المقررات', value: by((r) => r.source !== 'page') }], null, 'طالب')),
    h('div', {}, h('h3', {}, 'مفتاح الطالب (يجمع أجهزته)'),
      donut([{ label: 'معه مفتاح', value: by((r) => r.has_key) }, { label: 'بلا مفتاح', value: by((r) => !r.has_key) }], null, 'طالب')),
    h('div', {}, h('h3', {}, 'البحث عن جدول'),
      h('div', { class: 'mini-kpis' }, tile(n(s.searches), 'بحث'), tile(dur(s.avg_ms), 'متوسط وقته على الجهاز'), tile(s.avg_found == null ? '—' : s.avg_found.toFixed(1), 'جدول ناتج في المتوسط'), tile(pct(s.none_found, s.searches), 'بحث بلا أي جدول'))),
    h('div', {}, h('h3', {}, 'الاستيراد كل الأوقات'),
      h('div', { class: 'mini-kpis' }, tile(n(d.importWays.reduce((a, r) => a + r.devices, 0)), 'جهاز استورد'), tile(n(d.importWays.reduce((a, r) => a + r.imports, 0)), 'مرة استيراد')),
      h('p', { class: 'note' }, 'طريقة الاستيراد الوحيدة الآن هي زر الاستيراد (الإشارة المرجعية)، فلا تقسيم حسب الطريقة. ونوع الجهاز (جوال/كمبيوتر) لا يُسجَّل أصلًا.')));
}

function courses(d) {
  const groups = new Map();
  for (const r of d.courses) { const k = `${who(r.college)} · ${who(r.major)}`; groups.set(k, [...(groups.get(k) || []), r]); }
  return h('div', {},
    hbars(d.coursesAll.slice(0, 15).map((c) => ({ label: c.code, sub: c.name, value: c.people, tip: [`${c.code} ${c.name}`, `${n(c.people)} طالب استوردوه`] })), { wide: true, empty: 'لا مقررات لهذا الفصل' }),
    groups.size ? h('h3', {}, 'حسب التخصص') : null,
    groups.size ? h('div', { class: 'majors-grid' }, [...groups].map(([k, rows]) => h('div', { class: 'mini' }, h('b', {}, k),
      hbars(rows.map((r) => ({ label: r.code, sub: r.name, value: r.people, tip: [`${r.code} ${r.name}`, `${n(r.people)} طالب من ${k}`] })))))) : null,
    h('p', { class: 'note' }, `الفصل ${d.filters.term || '—'}. الطالب يُحسب مرة لكل مقرر مهما استورد. تاريخ الفترة لا ينطبق هنا (المقررات بلا تاريخ).`));
}

// The sections as the week, like the peak hours: day x hour, how many sections meet then.
const SEC_DAYS = ['', 'الأحد', 'الاثنين', 'الثلاثاء', 'الأربعاء', 'الخميس', 'الجمعة', 'السبت'];
let secMode = 'all';
function sectionWeek(d) {
  const cells = d.sectionWeek;
  if (!cells.length) return empty('لا شعب لهذا الفصل');
  const days = [...new Set(cells.map((c) => c.day))].sort((a, b) => a - b);
  const lo = Math.min(...cells.map((c) => c.h)), hi = Math.max(...cells.map((c) => c.h));
  const at = new Map(cells.map((c) => [`${c.day}-${c.h}`, c]));
  const box = h('div', {});
  const draw = () => {
    const val = (c) => (!c ? 0 : secMode === 'all' ? c.all : secMode === 'closed' ? c.closed : c.all ? c.closed / c.all : 0);
    const b = bands(cells.map(val));
    const peak = cells.reduce((a, b) => (val(b) > val(a) ? b : a));
    const hours = hi - lo + 1;
    const grid = h('div', { class: 'heat sec ' + secMode, style: `grid-template-columns:64px repeat(${hours}, minmax(26px, 1fr))`, role: 'grid', 'aria-label': 'الشعب حسب اليوم والساعة' },
      h('span', { class: 'heat-corner' }),
      Array.from({ length: hours }, (_, i) => h('span', { class: 'heat-hour' }, hourName(lo + i))),
      days.map((dd) => [h('span', { class: 'heat-day' }, SEC_DAYS[dd] || dd), Array.from({ length: hours }, (_, i) => {
        const c = at.get(`${dd}-${lo + i}`), v = val(c);
        const el = h('span', { class: 'heat-cell' + (c && c === peak && v ? ' peak' : ''), style: v ? `--a:${b.alpha(v).toFixed(3)}` : null, 'data-zero': v ? null : '' },
          secMode === 'rate' && c?.all ? h('i', {}, `${Math.round(100 * v)}`) : c && secMode !== 'rate' && v ? h('i', {}, v) : null);
        hoverTip(el, [`${SEC_DAYS[dd]} ${hourName(lo + i)} – ${hourName(lo + i + 1)}`, `${n(c?.all || 0)} شعبة تُدرَّس`, `منها ${n(c?.closed || 0)} مغلقة (${pct(c?.closed || 0, c?.all || 0)})`]);
        return el;
      })]));
    const pk = peak && val(peak) ? `${SEC_DAYS[peak.day]} ${hourName(peak.h)}` : '—';
    const say = { all: `أزحم ساعة: ${pk} (${n(peak.all)} شعبة).`, closed: `أكثر ساعة فيها شعب مغلقة: ${pk} (${n(peak.closed)} مغلقة).`, rate: `أعلى نسبة إغلاق: ${pk} (${pct(peak.closed, peak.all)} من ${n(peak.all)} شعبة).` }[secMode];
    box.replaceChildren(h('p', { class: 'callout' }, say), h('div', { class: 'heat-scroll' }, grid),
      h('div', { class: 'legend' }, secMode === 'rate' ? 'نسبة الإغلاق:' : 'شعب:', bandKey(b, secMode === 'rate' ? (x) => `${Math.round(100 * x)}%` : n, secMode === 'all' ? '' : 'brass'), h('span', { class: 'muted' }, ' · الدرجات بالترتيب · الشعبة تُحسب في كل ساعة تُدرَّس فيها')));
  };
  const modes = [['all', 'كل الشعب'], ['closed', 'المغلقة'], ['rate', 'نسبة الإغلاق %']];
  const seg = h('div', { class: 'presets seg', role: 'group', 'aria-label': 'ماذا تعرض' }, modes.map(([k, label]) => h('button', { type: 'button', 'aria-pressed': String(secMode === k),
    onclick: (e) => { secMode = k; for (const b of seg.children) b.setAttribute('aria-pressed', String(b === e.currentTarget)); draw(); } }, label)));
  draw();
  return h('div', {}, seg, box);
}
// Every section of the most imported courses, one square each: open or closed.
function sectionGrid(d) {
  if (!d.sectionGrid.length) return empty('لا شعب لهذا الفصل');
  const changed = new Set(d.changes.map((c) => c.code)), waiting = new Set(d.pending.map((c) => c.code));
  return h('div', {},
    h('div', { class: 'legend' }, h('span', { class: 'sw sq-open' }), 'مفتوحة', h('span', { class: 'sw sq-closed' }), 'مغلقة', h('span', { class: 'sw sq-prac' }), 'عملي (إطار)',
      h('span', { class: 'tag t-changed' }, 'تغيّر في الفترة'), h('span', { class: 'tag t-wait' }, 'نسخة تنتظر طالبًا ثانيًا')),
    h('ol', { class: 'sgrid' }, d.sectionGrid.map((c) => {
      const closed = c.sections.filter((s) => s.status === 'closed').length;
      const row = h('li', {},
        h('span', { class: 'sg-name' }, h('b', {}, c.code), h('small', {}, c.name),
          changed.has(c.code) ? h('span', { class: 'tag t-changed' }, 'تغيّر') : null, waiting.has(c.code) ? h('span', { class: 'tag t-wait' }, 'ينتظر') : null),
        h('span', { class: 'sg-cells' }, c.sections.map((s) => {
          const sq = h('span', { class: `sq ${s.status === 'closed' ? 'sq-closed' : 'sq-open'}${s.type === 'practical' ? ' sq-prac' : ''}` });
          hoverTip(sq, [`${c.code} شعبة ${s.number}`, `${s.type === 'practical' ? 'عملي' : 'نظري'} · ${s.status === 'closed' ? 'مغلقة' : 'مفتوحة'}`]);
          return sq;
        })),
        h('span', { class: 'sg-n' }, `${n(closed)}/${n(c.sections.length)}`, h('small', {}, `${n(c.people)} طالب`)));
      return row;
    })),
    h('p', { class: 'note' }, 'المقررات الأكثر استيرادًا (حتى 40). الرقم: الشعب المغلقة من كل الشعب، وتحته كم طالب استورد المقرر.'));
}

function sections(d) {
  const s = d.sections;
  const tile = (v, label) => h('div', {}, h('b', {}, v), label);
  return h('div', {},
    h('div', { class: 'mini-kpis' }, tile(n(s.sections), 'شعبة'), tile(n(s.courses), 'مقرر'), tile(`${n(s.closed)} (${pct(s.closed, s.sections)})`, 'مغلقة'),
      tile(n(d.changes.length), 'مقرر تغيّر في الفترة'), tile(n(d.pending.length), 'نسخة تنتظر'), tile(s.last_seen ? dayName(s.last_seen) : '—', 'آخر تأكيد')),
    h('h3', {}, 'الأسبوع: متى تُدرَّس الشعب'), sectionWeek(d),
    h('h3', {}, 'شعب كل مقرر'), sectionGrid(d),
    tableView('المقررات المتغيرة والمنتظرة', h('div', { class: 'two' },
      table(['تغيّر', 'الاسم', 'اليوم'], d.changes.map((c) => [c.code, c.name || '—', dayName(c.day, true)]), { empty: 'لم يتغير أي مقرر في هذه الفترة' }),
      table(['ينتظر', 'أول ما وصل', 'طلاب أرسلوه'], d.pending.map((c) => [c.code, dayName(c.day, true), n(c.votes)]), { num: [2], empty: 'لا شيء ينتظر' }))),
    h('p', { class: 'note' }, 'مع اختيار كلية أو تخصص: مقررات طلابها فقط. النسخة الجديدة من شعب المقرر لا تظهر للطلاب حتى يرسلها طالبان مختلفان.'));
}

function community(d) {
  const c = d.community;
  const joins = c.join_clicks + c.joined_clicks;
  const silent = Math.max(0, c.shown - joins - c.later_clicks);
  return h('div', { class: 'two' },
    h('div', {}, c.shown ? donut([{ label: 'ضغط «انضم»', value: c.join_clicks }, { label: 'ضغط «انضممت»', value: c.joined_clicks }, { label: 'ضغط «لاحقًا»', value: c.later_clicks }, { label: 'أغلقها بلا رد', value: silent, cls: 'c-4' }], pct(joins, c.shown), 'انضموا')
      : empty('ما سُجّل ظهور النافذة بعد (يبدأ مع تحديث الموقع)')),
    h('div', {}, h('h3', {}, 'من رآها إلى من انضم'),
      hbars([{ label: 'ظهرت النافذة', value: c.shown, sub: `${n(c.shown_people)} طالب` }, { label: 'انضموا منها', value: joins, sub: `${n(c.joined_people)} طالب` },
        { label: 'كل نقرات رابط واتساب', value: c.whatsapp_clicks, sub: `${n(c.whatsapp_people)} طالب · النافذة والبطاقة والرئيسية`, cls: 'brass' }]),
      h('p', { class: 'note' }, 'تسجيل ظهور النافذة يبدأ مع تحديث الموقع الحالي، فما قبله يظهر صفرًا. «أغلقها بلا رد»: ظهرت ولم يُضغط فيها شيء.')));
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
    card('الشعب', `الفصل ${f.term || '—'}. كل الطلاب، أو مقررات الكلية والتخصص المختارين.`, sections(d)),
    card('نافذة مجتمع واتساب', null, community(d)),
    footer(d),
  ];
}

load();
