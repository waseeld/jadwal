// The owner's numbers page: /api/stats?key=STATS_KEY (the key is set in Cloudflare as a secret).
// Only counts and averages, from the tables in lib/db.js. Real site only (not the demo/sample).
// Optional: &days=7 (default 30).
import { withTables, dayOf } from '../../lib/db.js';

const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
const secs = (ms) => (ms == null ? '—' : ms < 60000 ? `${Math.round(ms / 1000)} ث` : `${(ms / 60000).toFixed(1)} د`);

const PAGES = { '/': 'الرئيسية', '/import': 'الاستيراد', '/plan': 'الرغبات', '/results': 'النتائج', '/data': 'البيانات', '/terms': 'الشروط', '/privacy': 'الخصوصية', '/refund': 'التبرعات' };
const pageName = (p) => PAGES[p] || p;

// Constant-time compare, so the key cannot be guessed letter by letter.
function same(a, b) {
  const x = new TextEncoder().encode(a), y = new TextEncoder().encode(b);
  let d = x.length ^ y.length;
  for (let i = 0; i < Math.max(x.length, y.length); i++) d |= (x[i] || 0) ^ (y[i] || 0);
  return d === 0;
}

function table(title, note, head, rows) {
  return `<section><h2>${esc(title)}</h2>${note ? `<p class="note">${esc(note)}</p>` : ''}
<table><thead><tr>${head.map((h) => `<th>${esc(h)}</th>`).join('')}</tr></thead>
<tbody>${rows.length ? rows.map((r) => `<tr>${r.map((c) => `<td>${esc(c)}</td>`).join('')}</tr>`).join('') : `<tr><td colspan="${head.length}">لا شيء بعد</td></tr>`}</tbody></table></section>`;
}

export async function stats(DB, days) {
  const since = dayOf(Date.now() - (days - 1) * 864e5);
  // The batches (one row each) opened back into one line per event.
  // `person`: the student key when the browser has one (the same student on several devices counts
  // once), else the browser id.
  const EV = `WITH events AS (SELECT v.anon, COALESCE((SELECT NULLIF(d.student, '') FROM devices d WHERE d.anon = v.anon), v.anon) AS person, v.visit, v.mode, v.day,
      json_extract(j.value, '$.ts') AS ts, json_extract(j.value, '$.type') AS type, json_extract(j.value, '$.page') AS page,
      json_extract(j.value, '$.target') AS target, json_extract(j.value, '$.n') AS n, json_extract(j.value, '$.ms') AS ms
    FROM visits v, json_each(v.events) j WHERE v.day >= ?1) `;
  const q = (sql, ...a) => DB.prepare(EV + sql).bind(...a).all().then((r) => r.results || []);
  const one = (sql, ...a) => DB.prepare(EV + sql).bind(...a).first();
  const R = "mode = 'real' AND day >= ?1";

  const totals = await one(`SELECT COUNT(DISTINCT person) AS users, COUNT(DISTINCT visit) AS visits, COUNT(*) AS events FROM events WHERE ${R}`, since);
  const imported = await one(`SELECT COUNT(DISTINCT person) AS n FROM events WHERE ${R} AND type = 'import'`, since);
  const searched = await one(`SELECT COUNT(DISTINCT person) AS n FROM events WHERE ${R} AND type = 'search'`, since);
  const visitLen = await one(`SELECT AVG(len) AS avg FROM (SELECT MAX(ts) - MIN(ts) AS len FROM events WHERE ${R} GROUP BY visit HAVING COUNT(*) > 1)`, since);

  const majors = await q(`SELECT d.college, d.major, COUNT(DISTINCT COALESCE(NULLIF(d.student, ''), d.anon)) AS users, COUNT(*) AS devices, SUM(d.imports) AS imports,
      (SELECT COUNT(DISTINCT e.visit) FROM events e JOIN devices d2 ON d2.anon = e.anon WHERE d2.college = d.college AND d2.major = d.major AND e.mode = 'real' AND e.day >= ?1) AS visits
    FROM devices d GROUP BY d.college, d.major ORDER BY users DESC`, since);
  const perDay = await q(`SELECT day, COUNT(DISTINCT person) AS users, COUNT(DISTINCT visit) AS visits,
      SUM(type = 'import') AS imports, SUM(type = 'search') AS searches
    FROM events WHERE ${R} GROUP BY day ORDER BY day DESC`, since);
  const pages = await q(`SELECT page, SUM(type = 'view') AS views, COUNT(DISTINCT CASE WHEN type = 'view' THEN person END) AS users,
      SUM(CASE WHEN type = 'time' THEN ms END) * 1.0 / NULLIF(COUNT(DISTINCT CASE WHEN type = 'time' THEN visit END), 0) AS avg_ms
    FROM events WHERE ${R} GROUP BY page ORDER BY views DESC`, since);
  const clicks = await q(`SELECT page, target, COUNT(*) AS clicks, COUNT(DISTINCT person) AS users
    FROM events WHERE ${R} AND type = 'click' GROUP BY page, target ORDER BY clicks DESC LIMIT 60`, since);
  const uses = await q(`SELECT visits, COUNT(*) AS users FROM (SELECT person, MIN(COUNT(DISTINCT visit), 10) AS visits FROM events WHERE ${R} GROUP BY person) GROUP BY visits ORDER BY visits`, since);
  const search = await one(`SELECT AVG(ms) AS avg, AVG(n) AS found FROM events WHERE ${R} AND type = 'search'`, since);

  const pct = (n) => (totals.users ? ` (${Math.round((100 * n) / totals.users)}%)` : '');
  const body = [
    `<div class="cards">
      <div><b>${totals.users}</b>مستخدم</div>
      <div><b>${totals.visits}</b>زيارة</div>
      <div><b>${imported.n}</b>استوردوا${pct(imported.n)}</div>
      <div><b>${searched.n}</b>بحثوا عن جدول${pct(searched.n)}</div>
      <div><b>${secs(visitLen?.avg)}</b>متوسط مدة الزيارة</div>
      <div><b>${secs(search?.avg)}</b>متوسط وقت البحث</div>
    </div>`,
    table('حسب الكلية والتخصص', 'من استورد. «طلاب»: الطالب الواحد على أكثر من جهاز يُحسب مرة. «زيارات» في الفترة المختارة.', ['الكلية', 'التخصص', 'طلاب', 'أجهزة', 'مرات الاستيراد', 'زيارات'],
      majors.map((r) => [r.college, r.major, r.users, r.devices, r.imports, r.visits])),
    table('كل يوم', 'بتوقيت مكة.', ['اليوم', 'مستخدمون', 'زيارات', 'استيراد', 'بحث'], perDay.map((r) => [r.day, r.users, r.visits, r.imports, r.searches])),
    table('الصفحات', 'الوقت: متوسط ما تبقى الصفحة على الشاشة في الزيارة.', ['الصفحة', 'مرات الفتح', 'مستخدمون', 'متوسط الوقت'],
      pages.map((r) => [pageName(r.page), r.views, r.users, secs(r.avg_ms)])),
    table('أكثر النقرات', 'كلمات الزر أو الرابط كما تظهر للطالب.', ['الصفحة', 'على', 'نقرات', 'مستخدمون'], clicks.map((r) => [pageName(r.page), r.target, r.clicks, r.users])),
    table('عدد مرات الاستخدام', 'كم زيارة لكل مستخدم (10 تعني 10 أو أكثر).', ['زيارات', 'مستخدمون'], uses.map((r) => [r.visits, r.users])),
  ].join('\n');
  return body;
}

export async function onRequestGet({ request, env }) {
  const url = new URL(request.url);
  const key = url.searchParams.get('key') || '';
  if (!env.STATS_KEY || !env.DB || !same(key, env.STATS_KEY)) return new Response('Not found', { status: 404 });
  const days = Math.min(365, Math.max(1, Number(url.searchParams.get('days')) || 30));
  const body = await withTables(env.DB, () => stats(env.DB, days));
  const link = (d) => `<a href="?key=${encodeURIComponent(key)}&days=${d}"${d === days ? ' class="on"' : ''}>${d} يوم</a>`;
  const html = `<!DOCTYPE html><html lang="ar" dir="rtl"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<meta name="robots" content="noindex"><title>أرقام جدول</title><style>
body{font-family:system-ui,sans-serif;margin:0;padding:24px;background:#f6f8f6;color:#1d2a22}
h1{margin:0 0 4px}h2{margin:28px 0 6px;font-size:18px}.note{margin:0 0 8px;color:#5b6b61;font-size:13px}
nav a{margin-inline-end:10px;color:#1f6b45}nav a.on{font-weight:700}
.cards{display:grid;grid-template-columns:repeat(auto-fit,minmax(150px,1fr));gap:10px;margin-top:16px}
.cards div{background:#fff;border:1px solid #dfe7e1;border-radius:12px;padding:12px}.cards b{display:block;font-size:24px}
table{border-collapse:collapse;width:100%;background:#fff;border:1px solid #dfe7e1;border-radius:12px;overflow:hidden;font-size:14px}
th,td{padding:8px 10px;border-bottom:1px solid #eef2ef;text-align:start}th{background:#eef5f0}
</style></head><body><h1>أرقام جدول</h1><nav>${[1, 7, 30, 90].map(link).join('')}</nav>
<p class="note">آخر ${days} يوم، الموقع الحقيقي فقط. لا أسماء ولا أرقام جامعية: كل مستخدم رقم عشوائي من متصفحه.</p>
${body}</body></html>`;
  return new Response(html, { headers: { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-store', 'referrer-policy': 'no-referrer', 'x-robots-tag': 'noindex' } });
}
