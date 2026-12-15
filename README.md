# جدول · Jadwal

**جدول** يرتّب لطلاب الجامعة الإسلامية بالمدينة المنورة أفضل جدول دراسي بلا تعارض، حسب رغباتهم: أكثر أيام إجازة، بداية متأخرة، نهاية مبكرة، وقت للغداء، وشعب مفتوحة.

**Jadwal** builds the best clash-free class schedule for students of the Islamic University of Madinah, from their own wishes: the most days off, a late start, an early finish, a lunch break, open sections only.

🌐 **[jadwal-iu.pages.dev](https://jadwal-iu.pages.dev)** · [تجربة ببيانات نموذجية / try it with sample data](https://jadwal-iu.pages.dev/demo)

## كيف يعمل · How it works

1. **استيراد المقررات:** تفتح صفحة المقررات المطروحة في بوابة الجامعة بنفسك، وزر «جدول» المحفوظ في المفضلة ينسخ جدول المقررات فقط. ويمكن أيضًا رفع الصفحة محفوظةً (`.html` أو `.mhtml` أو `.webarchive`).
2. **الرغبات:** تختار المقررات وما يهمك في الجدول.
3. **النتائج:** يبحث جدول في كل التوزيعات الممكنة ويعرض أفضلها أولًا، وتقدر تحفظ الجدول صورةً أو تضيفه للتقويم.

1. **Import:** open the offered-courses page on the university portal yourself; the Jadwal bookmark copies only the course table. A saved page (`.html`, `.mhtml`, `.webarchive`) works too.
2. **Wishes:** pick your courses and what matters to you.
3. **Results:** Jadwal searches every combination and shows the best schedules first. Save one as an image or add it to your calendar.

## الخصوصية · Privacy

- لا يطلب جدول كلمة مرور البوابة أبدًا، ولا يسجّل نيابةً عنك.
- البحث يعمل على جهازك، ومقرراتك ورغباتك ونتائجك تبقى في متصفحك.
- بعد الاستيراد تُرسل الشعب المطروحة فقط (بدون اسم الطالب أو رقمه) لبناء قائمة شعب الفصل للجميع، مع إحصاءات استخدام مجهولة الهوية.

- Jadwal never asks for your portal password and never registers for you.
- The search runs on your device; your courses, wishes and results stay in your browser.
- After an import, only the offered sections (never your name or student number) are sent, to build the term's section list, along with anonymous usage counts.

## التشغيل محليًا · Run it locally

Needs Node.js 22 or newer.

```
npm install
npm test
npm start          # builds dist/ and serves it on http://localhost:3000
```

`npm run dev` serves the plain source files instead (no bundling).

## Project layout

| Path | What it is |
| --- | --- |
| `public/` | The site: page, code, styles, fonts, guide videos |
| `public/engine/` | The search engine (branch and bound, best schedules first) and its worker |
| `public/import/` | Reads the portal page: the bookmark's table, `.html`, `.mhtml` or `.webarchive` |
| `demo/` | The demo site (تجريبي): example data per major and its styles (`npm run build:demo`) |
| `demo/sample.json` | Sample data for `/demo`: a real course list (12 courses, 144 sections), with nothing about any student. Made by `tools/make-sample.mjs` |
| `site.config.json` | Site settings: term, registration banner, community link, support accounts |
| `tools/build.mjs` | Builds `dist/`: bundles and minifies the code, makes `config.json`, the import bookmark and the service worker |
| `tools/serve.mjs` | Small local server for `dist/` |
| `functions/` | Cloudflare functions: sends the guide videos in parts (iPhone Safari needs it), and `api/sections.js` keeps the imported sections |
| `admin/` | The owner's private dashboard (behind Cloudflare Access) |
| `test/` | Tests (`npm test`) |

Hosting and setup notes for the live site are in [docs/OPERATIONS.md](docs/OPERATIONS.md).

## ملاحظات واقتراحات · Feedback

زر «ملاحظة» في كل صفحة من الموقع، أو افتح [Issue](https://github.com/ji2v111/jadwal/issues) هنا.

Use the «ملاحظة» button on the site, or open an [issue](https://github.com/ji2v111/jadwal/issues).

## الحقوق · Copyright

© 2026 Ismail. جميع الحقوق محفوظة. الكود منشور للاطلاع، ولا يُسمح بنسخه أو إعادة نشره دون إذن.

All rights reserved. The code is public to read, not to copy or republish without permission.
