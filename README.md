# Jadwal (جدول)

Finds the best clash-free class schedule for Islamic University of Madinah students.

A static site: the import bookmark copies the course table from the university portal, the browser
reads it, and the search runs on the student's device in a Web Worker. Courses, wishes and results
stay in the browser (localStorage). After an import, only the offered sections (never the student)
are sent to `/api/sections`, which keeps a list of the term's sections (see below).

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
| `functions/` | Cloudflare functions: sends the guide videos in parts (iPhone Safari needs it), and `api/sections.js` keeps the imported sections |
| `admin/` | The owner's private numbers dashboard, served at `/api/stats` by `functions/api/stats/[[path]].js` (read only on the same D1, behind Cloudflare Access). See `admin/README.md` |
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

## The section list (`/api/sections`)

After a real import (not the demo or the sample), the browser sends the offered sections to
`functions/api/sections.js`: course code and name, section number and type, hours, status,
instructor, days, times and rooms. Nothing about the student: no name, no student number, no wishes;
the function keeps no IP address, device or import time. Each section is one row, unique by its
key (term + course + type + number), so it is never stored twice however many students import it.

Kept per course, and changed for everyone only when **2 different students** (the student key, else
the browser id; `SECTIONS_QUORUM` can raise it) sent the very same new version. One student alone,
however many times they send, changes nothing that others see. Every version ever sent is kept in
`section_versions` (when it was first sent, when it was shown, when it was replaced); who sent which
version is in `section_votes`. A course that comes in the same as shown only moves `last_seen` (at
most one write a day). Courses not in an import are left alone.

Writes are protected (`lib/guard.js`): 5 requests a minute per browser and 500 per IP address
(kept in the function's memory, so no D1 writes), at most 300 sections a request and 500 events a
visit, and, once `TURNSTILE_SECRET` is set, a Cloudflare Turnstile pass (`/api/pass`, invisible,
good for 12 hours). Anything refused only means it is not saved; the student's import and schedule
never wait on it.

It needs a Cloudflare D1 database bound to the Pages project:

1. Cloudflare dashboard → Storage & Databases → D1 → Create, name it `jadwal-sections`.
2. Workers & Pages → jadwal → Settings → Bindings → Add → D1 database: variable name `DB`,
   database `jadwal-sections`. Do it for both Production and Preview.
3. Deploy again. The table makes itself on the first import.

Without the binding the function does nothing. To read the list: D1 → `jadwal-sections` → Console,
for example `SELECT code, name, type, number, instructor, meetings FROM sections WHERE term = '1448-2' ORDER BY code, number;`.

## Usage numbers (how many students, by college and major)

The same request counts the student once per term (the browser keeps `jadwal.counted` = the term,
so a second import on that browser is not counted again). The college and major are told from the
imported course codes (`lib/guess-major.js`, using `lib/majors.js`, made from `demo/data` by
`node tools/make-majors.mjs`); when it cannot tell, it writes «غير معروف». Only counts are kept, in
the `usage` table: term, college, major, day, students. Nothing about any one student.

`/api/sections` shows the totals (sections and students). For the numbers by college and major, in
the D1 console:

```
SELECT college, major, SUM(students) AS students FROM usage WHERE term = '1448-2' GROUP BY college, major ORDER BY students DESC;
```

## How the site is used (pages, clicks, time)

`public/track.js` keeps, and sends as one batch to `/api/events` when the page is hidden or closed
or every 5 minutes (one D1 row per batch, in the `visits` table, events as JSON): each page opened, the time it stayed on
screen, clicks (the button's own words or the link), imports and searches. Each browser gets a random
id (`jadwal.anon` in localStorage) and each visit its own id; no name, student number or IP address.
The import ties that random id to the college and major (`devices` table).

The owner's dashboard: `/api/stats` (page, files and `/api/stats/data`), behind Cloudflare Access
(sign in with the owner's email). The function checks the Access token again (`lib/access.js`) and needs `ACCESS_TEAM_DOMAIN` and
`ACCESS_AUD` set on the Pages project; without them, or without a good token, it answers 404.

## Cloudflare settings for the protections

1. Turnstile: Cloudflare dashboard → Turnstile → Add widget, hostname `jadwal-iu.pages.dev`, widget
   mode **Invisible**. Put the site key in `site.config.json` → `turnstileSiteKey`, and the secret in
   Pages → Settings → Variables and Secrets → `TURNSTILE_SECRET` (type Secret).
2. Access for `/api/stats`: Zero Trust → Access → Applications → Add → Self-hosted, domain
   `jadwal-iu.pages.dev`, path `api/stats`, policy Allow → Emails → the owner's email. Copy the
   application's AUD tag into `ACCESS_AUD` and the team domain (`<team>.cloudflareaccess.com`) into
   `ACCESS_TEAM_DOMAIN` (Pages → Settings → Variables and Secrets).
   If Access does not accept the `pages.dev` domain there: Pages → jadwal → Settings → General →
   enable the access policy (it makes an Access application for `*.jadwal-iu.pages.dev`), then in
   Zero Trust → Access → Applications open it → Configure → remove the `*` from the subdomain, set
   the path `api/stats`, save (rename it if asked). Re-enable the preview policy afterwards if
   previews should stay private (Cloudflare docs: Pages known issues, "Enable Access on your
   pages.dev domain").

## Feedback (`/api/feedback`)

The «ملاحظة» button on every page (not on the demo site) opens a short form: the part of the site,
a reason, and an optional description (1000 characters at most). `functions/api/feedback.js` checks
every field again (`lib/feedback.js`): same-site JSON only, fixed lists for the part and reason,
text cleaned of control and direction-override characters, a fresh Cloudflare Turnstile token for
each note (while `TURNSTILE_SECRET` is set), 3 a minute per browser in memory, and 5 an hour, 15 a
day per browser and 2000 a day in all, kept in D1 (`feedback` table, made on first use). The note is
kept with the browser's random id, so the owner's reply from the dashboard (`/api/stats`, section
«الملاحظات», behind Cloudflare Access) shows on that browser's next visit. Text is shown with
`textContent` only, on both sides.
