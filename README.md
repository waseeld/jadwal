# Jadwal (جدول)

Finds the best clash-free class schedule for Islamic University of Madinah students.

A static site with no server: the import bookmark copies the course table from the university
portal, the browser reads it, and the search runs on the student's device in a Web Worker.
Nothing is sent anywhere; courses, wishes and results stay in the browser (localStorage).

## Run it

Needs Node.js 22 or newer.

```
npm install
npm test
npm start          # builds dist/ and serves it on http://localhost:3000
```

`npm run dev` serves the plain source files instead (no bundling), for working on the site.

## Folders

| Path | What it is |
| --- | --- |
| `public/` | The site: page, code, styles, fonts, guide videos |
| `public/engine/` | The search engine (branch and bound, best schedules first) and its worker |
| `public/import/` | Reads the portal page: the bookmark's table, `.html`, `.mhtml` or `.webarchive` |
| `demo/` | The demo site (تجريبي): example data per major and its styles (`npm run build:demo`) |
| `demo/sample.json` | The sample data of `/demo` on the main site: a real student's course list (12 courses, 144 sections), no name or student number. Made by `tools/make-sample.mjs` |
| `site.config.json` | Term, registration banner, WhatsApp, donation accounts |
| `tools/build.mjs` | Builds `dist/`: bundles and minifies the code, obfuscates the engine, makes `config.json`, the import bookmark and the service worker |
| `tools/serve.mjs` | Small local server for `dist/` |
| `functions/` | One tiny Cloudflare function: sends the guide videos in parts (iPhone Safari needs it) |
| `test/` | Tests (`npm test`) |

## The sample-data demo (`/demo`)

`/demo` on the main site is the real app with `demo/sample.json` put in, starting at the wishes, with a
bar on every page saying the data is sample data and a «جرّب على بياناتك الحقيقية» button. It keeps its own
saved copy (`jadwal.sample.v1`), so it never touches the visitor's real courses. A `demo.` host turns it on too.

## Settings

Edit `site.config.json`, then build. The build checks it: an account with a bad IBAN is left out,
and a QR is shown only if its image is in `public/banks/`.

| Field | Meaning |
| --- | --- |
| `term`, `termStart`, `termWeeks` | Current term (e.g. `1448-2`), first Sunday of classes, weeks (for the calendar file) |
| `registration` | Landing banner: `soon`, `open` or `off` |
| `community` | WhatsApp community invite link (`https://chat.whatsapp.com/...`), shown as «انضم لمجتمع جدول»; used before `whatsapp` |
| `whatsapp` | WhatsApp number, digits only (empty hides the link) |
| `portalOrigins` | Pages the import bookmark is accepted from |
| `accountName` | Name shown on the donation accounts |
| `accounts` | `{ "bank", "iban", "number"?, "qr"? }`. Bank ids: stcbank alrajhi snb alinma riyad sab albilad aljazira anb saib d360 stcpay urpay barq other |

## Hosting

Cloudflare Pages, connected to this repository:

- Build command: `npm run build`
- Build output directory: `dist`
- Environment variable: `NODE_VERSION` = `22`

Every push to `main` publishes the site. `public/_headers` sets the security headers.

## Guide videos

The bookmark guides (`public/guide-bm-*.mp4`) are recordings of `public/guide-bookmark.js`.
To record them again: `npm run dev`, then `node tools/record-guide.mjs`.
