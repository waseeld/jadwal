// The owner's dashboard page (admin/public) as one JavaScript module, lib/admin-files.js, that
// functions/api/stats/[[path]].js serves after checking Cloudflare Access. The files travel inside
// the function itself, not as static files of the site: Pages answers a static file it cannot find
// with the site's own home page (200), which is how the first version ended up on the home page.
// The build writes it again every time; test/admin.test.js checks the kept copy is up to date.
import { readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const ROOT = fileURLToPath(new URL('..', import.meta.url));
export const ADMIN_FILES = { 'index.html': 'text/html; charset=utf-8', 'app.js': 'text/javascript; charset=utf-8', 'app.css': 'text/css; charset=utf-8',
  'feedback.js': 'text/javascript; charset=utf-8', 'feedback.css': 'text/css; charset=utf-8' };
export const ADMIN_MODULE = ROOT + 'lib/admin-files.js';

export function adminFilesSource() {
  const files = Object.fromEntries(Object.entries(ADMIN_FILES).map(([name, type]) => [name, { type, body: readFileSync(ROOT + 'admin/public/' + name, 'utf8') }]));
  return `// Made by tools/admin-files.mjs from admin/public: do not change by hand.\nexport const FILES = ${JSON.stringify(files)};\n`;
}

export function writeAdminFiles() {
  writeFileSync(ADMIN_MODULE, adminFilesSource());
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) writeAdminFiles();
