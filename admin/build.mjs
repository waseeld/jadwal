// Builds the dashboard into admin/dist: its own page, code and styles, plus the site's fonts and
// icon (shared with the main site, so they are copied, not kept twice). Cloudflare Pages project
// "jadwal-admin": root directory `admin`, build command `node build.mjs`, output `dist`.
import { cpSync, mkdirSync, rmSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const here = (p) => fileURLToPath(new URL(p, import.meta.url));
const out = here('./dist/');
rmSync(out, { recursive: true, force: true });
cpSync(here('./public/'), out, { recursive: true });
mkdirSync(out + 'fonts', { recursive: true });
for (const f of ['readex-arabic.woff2', 'readex-latin.woff2']) cpSync(here('../public/fonts/' + f), out + 'fonts/' + f);
cpSync(here('../public/icon.svg'), out + 'icon.svg');
console.log('admin built:', out);
