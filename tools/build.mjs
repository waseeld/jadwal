// Builds the static site from public/ into dist/ (what Cloudflare Pages serves).
//   node tools/build.mjs          the real site: code bundled and minified, the search engine obfuscated
//   node tools/build.mjs --dev    plain source files, for working on the site and recording the guides
// The owner's dashboard (admin/public) goes to dist/api/stats/, behind Cloudflare Access (not in the demo).
// Also makes: config.json (from site.config.json), bookmarklet.txt (the import bookmark),
// app.bundle.css (the six style files as one) and sw.js (keeps the site on the device).
import { readFileSync, writeFileSync, mkdirSync, rmSync, cpSync, readdirSync, statSync, existsSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { qrSvg } from './qr.mjs';
import { join, relative, sep } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = fileURLToPath(new URL('..', import.meta.url));
const SRC = join(ROOT, 'public');

// The six style parts, sent as one file, in this order.
export const CSS_PARTS = ['app.css', 'app-wide.css', 'app-landing.css', 'app-landing2.css', 'app-landing3.css', 'app-pay.css'];
// Source files the page never loads: the drawn bookmark guides are only used to record the guide
// videos (tools/record-guide.mjs, with a --dev build).
const GUIDE_ONLY = ['guide-bookmark.js', 'guide.js'];

// ---------- settings ----------
const WALLETS = ['stcpay', 'urpay', 'barq'];
const BANK_IDS = new Set(['stcpay', 'urpay', 'barq', 'stcbank', 'alrajhi', 'snb', 'alinma', 'riyad', 'sab', 'albilad', 'aljazira', 'anb', 'saib', 'd360', 'other']);
const str = (v, max) => (typeof v === 'string' ? v.slice(0, max) : '');

// Donation accounts, checked: a bad IBAN is dropped, and a QR is kept only when its image is in public/banks/.
export function donationAccounts(cfg, publicDir = SRC) {
  const list = [];
  for (const b of Array.isArray(cfg.accounts) ? cfg.accounts : []) {
    const id = BANK_IDS.has(b.bank) ? b.bank : 'other';
    const number = String(b.number || '').replace(/\D/g, '');
    const holder = str(b.holder || cfg.accountName, 80);
    // STC Pay with only a phone number.
    if (id === 'stcpay' && !b.iban && /^\d{6,15}$/.test(number)) { list.push({ id, kind: 'stc', number, holder }); continue; }
    const iban = String(b.iban || '').replace(/\s/g, '').toUpperCase();
    if (!/^SA\d{22}$/.test(iban)) { console.warn(`site.config.json: account "${b.bank}" skipped (IBAN must be SA + 22 digits)`); continue; }
    const qr = typeof b.qr === 'string' && /^\/banks\/[\w.-]+\.(png|jpe?g|webp|svg)$/.test(b.qr) && existsSync(join(publicDir, b.qr)) ? b.qr : '';
    if (b.qr && !qr) console.warn(`site.config.json: QR "${b.qr}" not found in public/banks/, not shown`);
    list.push({ id, kind: WALLETS.includes(id) ? 'wallet' : 'bank', name: str(b.name, 40), iban, number: /^\d{6,15}$/.test(number) ? number : '', holder, qr });
  }
  return list.map((a, i) => ({ ...a, key: a.id + '-' + i }));
}

export function siteConfig(cfg, publicDir = SRC) {
  return {
    term: /^\d{4}-\d$/.test(cfg.term || '') ? cfg.term : 'dev',
    termStart: /^\d{4}-\d\d-\d\d$/.test(cfg.termStart || '') ? cfg.termStart : '',
    termWeeks: Number.isInteger(cfg.termWeeks) && cfg.termWeeks > 0 && cfg.termWeeks < 30 ? cfg.termWeeks : 16,
    portalOrigins: (Array.isArray(cfg.portalOrigins) && cfg.portalOrigins.length ? cfg.portalOrigins : ['https://eduportal.iu.edu.sa']).filter((o) => /^https:\/\/[\w.-]+$/.test(o)),
    accounts: donationAccounts(cfg, publicDir),
    // A WhatsApp community or group invite link (shown as «join the community»); only WhatsApp's own links.
    community: /^https:\/\/chat\.whatsapp\.com\/[\w/-]+$/.test(cfg.community || '') ? cfg.community : '',
    whatsapp: String(cfg.whatsapp || '').replace(/\D/g, ''),
    registration: ['soon', 'open', 'off'].includes(cfg.registration) ? cfg.registration : 'soon',
    // Cloudflare Turnstile's site key (public), for the pass that lets imports and usage be saved.
    turnstileSiteKey: /^[\w-]{10,100}$/.test(cfg.turnstileSiteKey || '') ? cfg.turnstileSiteKey : '',
  };
}

// ---------- the import bookmark ----------
// On the portal's offered-courses page, the bookmark copies the course table (with the hidden time
// and instructor fields), opens Jadwal and hands the table over with postMessage. Nothing goes in
// the URL. The site's address is left as __JADWAL_ORIGIN__: the page fills in its own address, so
// the same build works on jadwal.pages.dev, on a preview address, or on a domain added later.
export function bookmarklet() {
  const grab = readFileSync(join(SRC, 'import', 'pagegrab.js'), 'utf8').replace(/^\s*\/\/.*$/gm, '').replace(/export /g, '');
  const body = `(function(){
${grab}
var html = grabTable(document);
if (!html) { alert('جدول: افتح صفحة "المقررات المطروحة وفق الخطة" أولاً.\\nJadwal: open the offered courses page first.'); return; }
var O = "__JADWAL_ORIGIN__";
var payload = { type: 'jadwal-page', version: 4, html: html, ctx: grabContext(document), sk: null };
var keyReady = grabStudentKey(document).then(function (k) { payload.sk = k; });
var w = window.open(O + '/#/import?from=bookmark', '_blank');
if (!w) { alert('جدول: اسمح بالنوافذ المنبثقة ثم حاول مرة أخرى.\\nJadwal: allow pop-ups and try again.'); return; }
var sent = false;
function onMsg(e) {
  if (e.origin !== O || !e.data || e.data.type !== 'jadwal-ready' || sent) return;
  sent = true;
  window.removeEventListener('message', onMsg);
  keyReady.then(function () { w.postMessage(payload, O); });
}
window.addEventListener('message', onMsg);
})();`;
  const min = body.split('\n').map((l) => l.trim()).filter(Boolean).join('\n');
  // encodeURIComponent leaves the placeholder as it is (letters and _ only). The page puts its address
  // in encoded too; running the bookmark decodes the whole text once.
  return 'javascript:' + encodeURIComponent(min);
}

// ---------- the service worker ----------
export function serviceWorkerSource({ version, files }) {
  return `// Made by the build. Keeps the Jadwal site on this device (version ${version}).
const NAME = 'jadwal-ui-${version}';
const FILES = ${JSON.stringify(files)};
self.addEventListener('install', (e) => e.waitUntil(caches.open(NAME).then((c) => c.addAll(FILES)).then(() => self.skipWaiting())));
self.addEventListener('activate', (e) => e.waitUntil(caches.keys()
  .then((keys) => Promise.all(keys.filter((k) => k.startsWith('jadwal-ui-') && k !== NAME).map((k) => caches.delete(k))))
  .then(() => self.clients.claim())));
self.addEventListener('fetch', (e) => {
  const u = new URL(e.request.url);
  // Videos, the worker itself, the functions (/api/) and other sites always go to the network.
  if (e.request.method !== 'GET' || u.origin !== location.origin || u.pathname === '/sw.js' || u.pathname.startsWith('/api/') || /\\.(mp4|webm)$/.test(u.pathname)) return;
  // The page is kept as "/" (Cloudflare redirects /index.html to /). A kept answer that came
  // through a redirect is never given to a page load: the browser refuses it.
  const key = e.request.mode === 'navigate' ? '/' : u.pathname;
  e.respondWith(caches.open(NAME).then((c) => c.match(key)).then((hit) => (hit && !hit.redirected ? hit : fetch(e.request))));
});
`;
}

const walk = (dir) => readdirSync(dir, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? walk(join(dir, e.name)) : [join(dir, e.name)]));

// demo: the demo site (تجريبي) instead: the same app marked with data-demo="1", example data from
// demo/data (days, times and section numbers changed on purpose), no import, no donations, no videos.
export async function build({ dev = false, demo = false, out = join(ROOT, 'dist'), quiet = false } = {}) {
  // The page's address is "/", never "/index.html" (Cloudflare answers that with a redirect).
  const webPath = (file) => ('/' + relative(out, file).split(sep).join('/')).replace(/^\/index\.html$/, '/');
  rmSync(out, { recursive: true, force: true });
  mkdirSync(out, { recursive: true });

  // Plain files: fonts, icons, donation QR images, guide videos, Cloudflare headers and routes.
  for (const f of readdirSync(SRC, { withFileTypes: true })) {
    if (demo && (f.name === 'banks' || /\.(mp4|webm|png)$|^_routes\.json$/.test(f.name))) continue;
    if (f.isDirectory() ? ['fonts', 'banks'].includes(f.name) : /\.(svg|png|mp4|webm|ico)$|^_headers$|^_routes\.json$/.test(f.name)) cpSync(join(SRC, f.name), join(out, f.name), { recursive: true });
  }

  if (demo) {
    // Kept out of search engines; the example data and the demo styles.
    writeFileSync(join(out, '_headers'), readFileSync(join(SRC, '_headers'), 'utf8').replace(/^(\/\*\n)/m, '$1  X-Robots-Tag: noindex\n'));
    cpSync(join(ROOT, 'demo', 'data'), join(out, 'demo-data'), { recursive: true });
    cpSync(join(ROOT, 'demo', 'demo.css'), join(out, 'demo.css'));
  } else {
    const cfg = JSON.parse(readFileSync(join(ROOT, 'site.config.json'), 'utf8'));
    const site = siteConfig(cfg);
    // The community's QR code, drawn from its link in the Jadwal style (shown next to the button on computers).
    if (site.community) { writeFileSync(join(out, 'community-qr.svg'), qrSvg(site.community)); site.communityQr = '/community-qr.svg'; }
    writeFileSync(join(out, 'config.json'), JSON.stringify(site));
    // The owner's dashboard (admin/public): served only through functions/api/stats/[[path]].js,
    // which checks Cloudflare Access first, so these files are never handed out on their own.
    cpSync(join(ROOT, 'admin', 'public'), join(out, 'api', 'stats'), { recursive: true });
    const adminPage = readFileSync(join(out, 'api', 'stats', 'index.html'), 'utf8');
    for (const m of adminPage.matchAll(/(?:href|src)="\/([^"]+)"/g)) if (!existsSync(join(out, m[1]))) throw new Error('the dashboard loads a missing file: ' + m[1]);
    writeFileSync(join(out, 'bookmarklet.txt'), bookmarklet());
    // The sample data of the /demo page (a real student's course list, no name or student number).
    mkdirSync(join(out, 'demo'), { recursive: true });
    cpSync(join(ROOT, 'demo', 'sample.json'), join(out, 'demo', 'sample.json'));
  }

  const css = CSS_PARTS.map((f) => readFileSync(join(SRC, f), 'utf8')).join('\n');
  let html = readFileSync(join(SRC, 'index.html'), 'utf8');

  if (dev) {
    // The source as it is: every module, plus the drawn guides for tools/record-guide.mjs.
    for (const f of readdirSync(SRC, { withFileTypes: true })) {
      if (f.isDirectory() ? ['engine', 'import'].includes(f.name) : f.name.endsWith('.js')) cpSync(join(SRC, f.name), join(out, f.name), { recursive: true });
    }
    writeFileSync(join(out, 'app.bundle.css'), css);
  } else {
    const esbuild = await import('esbuild');
    // The page code: one file (plus a small part for the legal pages, loaded when opened).
    await esbuild.build({
      entryPoints: [join(SRC, 'app.js')], outdir: out, bundle: true, splitting: true, format: 'esm',
      minify: true, target: 'es2020', chunkNames: 'c-[hash]', legalComments: 'none', sourcemap: false, logLevel: 'warning',
    });
    // The search engine: bundled, minified, then obfuscated.
    const eng = await esbuild.build({
      entryPoints: [join(SRC, 'engine', 'worker.js')], bundle: true, format: 'iife', minify: true,
      target: 'es2020', legalComments: 'none', write: false, logLevel: 'warning',
    });
    const { default: Obf } = await import('javascript-obfuscator');
    const code = Obf.obfuscate(eng.outputFiles[0].text, {
      compact: true, simplify: true, target: 'browser-no-eval',
      identifierNamesGenerator: 'hexadecimal', renameGlobals: false,
      // The slower kinds of hiding stay off: the search runs millions of steps on phones. Measured on
      // the 12 demo majors: hiding the strings (stringArray) made the search 3x slower, so fewer
      // searches finished in time; renaming alone costs nothing.
      stringArray: false, splitStrings: false, controlFlowFlattening: false, deadCodeInjection: false, selfDefending: false, debugProtection: false,
      numbersToExpressions: false, transformObjectKeys: false, unicodeEscapeSequence: false,
      sourceMap: false, seed: 1448,
    }).getObfuscatedCode();
    mkdirSync(join(out, 'engine'), { recursive: true });
    writeFileSync(join(out, 'engine', 'worker.js'), code);
    const min = await esbuild.transform(css, { loader: 'css', minify: true, legalComments: 'none' });
    writeFileSync(join(out, 'app.bundle.css'), min.code);
    // One script now: the separate module hints and the HTML comments go.
    html = html.replace(/^\s*<link rel="modulepreload"[^>]*>\n/gm, '').replace(/^\s*<!--[\s\S]*?-->\n/gm, '');
  }
  if (demo) {
    html = html.replace('<html lang="ar" dir="rtl">', '<html lang="ar" dir="rtl" data-demo="1">')
      .replace('<title>جدول</title>', '<title>جدول · تجريبي</title>\n  <meta name="robots" content="noindex">')
      .replace('</head>', '  <link rel="stylesheet" href="/demo.css">\n</head>');
    if (!html.includes('data-demo="1"') || !html.includes('/demo.css')) throw new Error('index.html changed: demo flag or styles not set');
  }
  writeFileSync(join(out, 'index.html'), html);
  for (const m of html.matchAll(/(?:href|src)="\/([^"]+)"/g)) if (!existsSync(join(out, m[1]))) throw new Error('index.html loads a missing file: ' + m[1]);

  if (demo) {
    // Donations are on the main site only: no account detail may end up in the demo.
    for (const f of walk(out)) if (/\.(js|json|html)$/.test(f) && /SA\d{22}/.test(readFileSync(f, 'utf8'))) throw new Error('account detail found in ' + f);
    // The demo keeps nothing on the device (no service worker).
    if (!quiet) console.log(`Built the demo site into ${relative(ROOT, out) || out}`);
    return { files: walk(out).map(webPath) };
  }

  // The service worker: every file the site uses (not videos, not the guide drawings), and a
  // version made from their content, so any change reaches the devices on the next visit.
  // The dashboard (api/stats/) is the owner's only: never kept on students' devices.
  const files = walk(out).filter((f) => !/\.(mp4|webm)$|[\\/]_headers$|[\\/]_routes\.json$/.test(f) && !GUIDE_ONLY.some((g) => f.endsWith(sep + g)) && !webPath(f).startsWith('/api/')).sort();
  const h = createHash('sha1');
  for (const f of files) h.update(webPath(f) + ':').update(readFileSync(f)).update(';');
  const version = h.digest('hex').slice(0, 12);
  writeFileSync(join(out, 'sw.js'), serviceWorkerSource({ version, files: files.map(webPath) }));

  const kb = (f) => (statSync(join(out, f)).size / 1024).toFixed(0) + ' KB';
  if (!quiet) console.log(`Built the ${dev ? 'dev' : 'real'} site into ${relative(ROOT, out) || out} (version ${version}): app.js ${kb('app.js')}, engine ${kb('engine/worker.js')}, styles ${kb('app.bundle.css')}`);
  return { version, files: files.map(webPath) };
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  const a = process.argv.slice(2);
  await build({ dev: a.includes('--dev'), demo: a.includes('--demo'), ...(a.includes('--out') ? { out: a[a.indexOf('--out') + 1] } : {}) });
}
