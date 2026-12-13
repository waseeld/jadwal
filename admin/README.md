# أرقام جدول (jadwal-admin)

لوحة الأرقام الخاصة بصاحب جدول: موقع منفصل على Cloudflare Pages، يقرأ من قاعدة D1 نفسها
(`jadwal-sections`) ولا يكتب فيها شيئًا، ومحمي بـ Cloudflare Access (بريدك فقط). كل طلب للصفحة أو
للأرقام يُفحص فيه توقيع Access من جديد (`functions/_middleware.js` و`lib/access.js`)، فلو انحذف
تطبيق Access بالغلط تبقى اللوحة مقفلة (404).

## ما فيها

- الطلاب، الزيارات، من استورد وبحث وحفظ، الجدد والعائدون، وسيط وقت الزيارة.
- كل يوم (بتوقيت الرياض)، وأوقات الذروة (يوم × ساعة).
- رحلة الطالب: فتح ← استيراد ← بحث ← حفظ، ومن خرج عند كل خطوة.
- الطلاب حسب الكلية والتخصص والمقر (من البوابة أو مُخمَّن، و«غير معروف» و«لم يستورد بعد» ظاهرة بوضوح).
- الصفحات والوقت عليها، وأكثر الأزرار ضغطًا (الإنجليزي مدموج مع العربي).
- الاستيراد والبحث، والمقررات الأكثر استيرادًا (كلها وحسب التخصص)، والشعب المغلقة والمتغيرة والمنتظرة.
- نافذة مجتمع واتساب: كم مرة ظهرت ومن انضم.
- فلاتر: الفترة، الكلية، التخصص، المقر، الفصل.

«الطالب» = مفتاح الطالب إن وُجد (نفس الطالب على أكثر من جهاز يُحسب مرة)، وإلا رقم المتصفح
العشوائي. لا يخرج من الخادم أي رقم متصفح أو مفتاح طالب: فقط أعداد.

## الدقة

`test/admin.test.js` يبني بيانات مُختلَقة مليئة بالحالات الصعبة (زيارة تعبر منتصف الليل، طالب على
جهازين، زوار لم يستوردوا، تخصص مُخمَّن وغير معروف، الوضع التجريبي والعينة، أزرار بالإنجليزي، حفظ في
غير صفحة النتائج) ويقارن كل رقم في اللوحة بعدّ يدوي مكتوب بـ JavaScript منفصل عن SQL. ونفس
الاستعلامات مجرّبة على محرك D1 المحلي من Cloudflare (workerd) وتعطي نفس النتيجة.

وللتحقق على بياناتك الحقيقية: `verify.sql` فيه استعلامات مكتوبة بطريقة مختلفة عن استعلامات اللوحة
(الطلاب، الزيارات، من استورد وبحث، الطلاب كل يوم، والطلاب حسب الكلية والتخصص). الصقها في D1 Console
بنفس الفترة، ولازم تطلع نفس أرقام اللوحة.

## الكلفة (الخطة المجانية)

D1 يحسب كل حدث يُقرأ من JSON صفًا مقروءًا، فالأحداث تُقرأ ثلاث مرات فقط في كل تحميل وتُجمع في
SQL، والباقي يُحسب في الدالة. أسفل اللوحة يظهر كم صفًا قرأ آخر تحميل (الحد المجاني 5 ملايين في اليوم).

## تجربتها محليًا (بيانات مُختلَقة)

```
cd admin
node build.mjs && node dev.mjs     # http://localhost:8788
```

## الإعداد على Cloudflare (مرة واحدة)

1. **المشروع**: Workers & Pages ← Create ← Pages ← Connect to Git ← `ji2v111/jadwal`.
   - Project name: `jadwal-admin`
   - Production branch: `main`
   - Framework preset: None
   - Root directory: `admin`
   - Build command: `node build.mjs`
   - Build output directory: `dist`
   - Environment variable: `NODE_VERSION` = `22`
   - (اختياري) Settings ← Builds ← Build watch paths ← Include: `admin/*`, `lib/*`, `public/i18n.js`،
     عشان ما يُبنى مع كل تغيير في الموقع الرئيسي.
2. **قاعدة البيانات**: jadwal-admin ← Settings ← Bindings ← Add ← D1 database: الاسم `DB`،
   القاعدة `jadwal-sections`. للإنتاج والمعاينة كليهما.
3. **Access**: Zero Trust ← Access ← Applications ← Add ← Self-hosted:
   - Application name: `Jadwal admin`
   - Domains: `jadwal-admin.pages.dev` و `*.jadwal-admin.pages.dev` (الثاني لروابط المعاينة)
   - Policy: سياسة `admin` الموجودة (Allow ← بريدك).
   - بعد الحفظ انسخ **Application Audience (AUD) Tag**.
   - إن رفض Access نطاق `pages.dev`: jadwal-admin ← Settings ← General ← Enable access policy
     (يصنع تطبيقًا لـ `*.jadwal-admin.pages.dev`)، ثم افتحه في Zero Trust وأضف له النطاق
     `jadwal-admin.pages.dev` وسياسة `admin`.
4. **المتغيرات**: jadwal-admin ← Settings ← Variables and Secrets (للإنتاج والمعاينة):
   - `ACCESS_TEAM_DOMAIN` = `<فريقك>.cloudflareaccess.com`
   - `ACCESS_AUD` = الـ AUD Tag (لو صار عندك أكثر من تطبيق: افصل بينها بفاصلة `,`)
5. Deployments ← Retry deployment.

بدون المتغيرات أو بدون توقيع Access صحيح، كل الصفحات ترد 404.
